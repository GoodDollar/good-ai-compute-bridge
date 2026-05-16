// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

interface IERC20 {
    function transferFrom(address from, address to, uint256 value) external returns (bool);
}

/// @title AntSeedCreditVault
/// @notice Accepts bridged G$ deposits and mints non-withdrawable USD-micro compute credits.
/// @dev The vault intentionally has no withdrawal path for deposited G$ or treasury USDC. Off-chain
///      operators can spend credits for AntSeed usage and refund previously-spent/locked credits.
contract AntSeedCreditVault {
    uint256 public constant USD_MICRO = 1e6;

    IERC20 public immutable goodDollar;
    address public owner;
    bool public paused;

    /// @notice G$ per 1 USD, scaled by 1e18. Example: 100 G$ / USD => 100e18.
    uint256 public oracleRateGPerUsd;

    /// @notice Optional credit caps. Zero means uncapped.
    uint256 public globalCreditCapMicro;
    uint256 public perAccountCreditCapMicro;

    uint256 public totalCreditsMicro;
    uint256 public totalDepositedG;

    mapping(address => bool) public operators;
    mapping(address => uint256) public creditsMicro;
    mapping(address => uint256) public operatorDebitsMicro;

    event OwnershipTransferred(address indexed previousOwner, address indexed newOwner);
    event PausedSet(bool paused);
    event OperatorSet(address indexed operator, bool allowed);
    event OracleRateSet(uint256 oldRateGPerUsd, uint256 newRateGPerUsd);
    event CapsSet(uint256 globalCreditCapMicro, uint256 perAccountCreditCapMicro);
    event Deposited(
        address indexed account,
        address indexed beneficiary,
        uint256 gAmount,
        uint256 creditsMicro,
        uint256 rateGPerUsd
    );
    event CreditsSpent(address indexed account, address indexed operator, uint256 amountMicro, bytes32 indexed sessionId);
    event CreditsRefunded(address indexed account, address indexed operator, uint256 amountMicro, bytes32 indexed sessionId);

    error NotOwner();
    error NotOperator();
    error Paused();
    error ZeroAddress();
    error InvalidAmount();
    error InvalidRate();
    error CapExceeded();
    error InsufficientCredits();
    error RefundExceedsDebit();
    error TransferFromFailed();

    modifier onlyOwner() {
        if (msg.sender != owner) revert NotOwner();
        _;
    }

    modifier onlyOperator() {
        if (!operators[msg.sender]) revert NotOperator();
        _;
    }

    modifier whenNotPaused() {
        if (paused) revert Paused();
        _;
    }

    constructor(IERC20 _goodDollar, uint256 _oracleRateGPerUsd, address _owner) {
        if (address(_goodDollar) == address(0) || _owner == address(0)) revert ZeroAddress();
        _validateRate(_oracleRateGPerUsd);
        goodDollar = _goodDollar;
        oracleRateGPerUsd = _oracleRateGPerUsd;
        owner = _owner;
        emit OwnershipTransferred(address(0), _owner);
        emit OracleRateSet(0, _oracleRateGPerUsd);
    }

    function transferOwnership(address newOwner) external onlyOwner {
        if (newOwner == address(0)) revert ZeroAddress();
        emit OwnershipTransferred(owner, newOwner);
        owner = newOwner;
    }

    function setPaused(bool value) external onlyOwner {
        paused = value;
        emit PausedSet(value);
    }

    function setOperator(address operator, bool allowed) external onlyOwner {
        if (operator == address(0)) revert ZeroAddress();
        operators[operator] = allowed;
        emit OperatorSet(operator, allowed);
    }

    function setOracleRate(uint256 newRateGPerUsd) external onlyOwner {
        _validateRate(newRateGPerUsd);
        emit OracleRateSet(oracleRateGPerUsd, newRateGPerUsd);
        oracleRateGPerUsd = newRateGPerUsd;
    }

    function setCaps(uint256 newGlobalCreditCapMicro, uint256 newPerAccountCreditCapMicro) external onlyOwner {
        globalCreditCapMicro = newGlobalCreditCapMicro;
        perAccountCreditCapMicro = newPerAccountCreditCapMicro;
        emit CapsSet(newGlobalCreditCapMicro, newPerAccountCreditCapMicro);
    }

    function quoteCredits(uint256 gAmount) public view returns (uint256) {
        if (gAmount == 0) return 0;
        return (gAmount * USD_MICRO) / oracleRateGPerUsd;
    }

    function deposit(uint256 gAmount, address beneficiary) external whenNotPaused returns (uint256 mintedCreditsMicro) {
        if (beneficiary == address(0)) revert ZeroAddress();
        if (gAmount == 0) revert InvalidAmount();

        mintedCreditsMicro = quoteCredits(gAmount);
        if (mintedCreditsMicro == 0) revert InvalidAmount();
        _checkCreditCaps(beneficiary, mintedCreditsMicro);

        _safeTransferFrom(goodDollar, msg.sender, address(this), gAmount);

        creditsMicro[beneficiary] += mintedCreditsMicro;
        totalCreditsMicro += mintedCreditsMicro;
        totalDepositedG += gAmount;

        emit Deposited(msg.sender, beneficiary, gAmount, mintedCreditsMicro, oracleRateGPerUsd);
    }

    /// @notice Spend or lock credits for an AntSeed usage session.
    function spendCredits(address account, uint256 amountMicro, bytes32 sessionId) external onlyOperator whenNotPaused {
        if (account == address(0)) revert ZeroAddress();
        if (amountMicro == 0) revert InvalidAmount();
        if (creditsMicro[account] < amountMicro) revert InsufficientCredits();

        creditsMicro[account] -= amountMicro;
        totalCreditsMicro -= amountMicro;
        operatorDebitsMicro[account] += amountMicro;

        emit CreditsSpent(account, msg.sender, amountMicro, sessionId);
    }

    /// @notice Refund previously-spent/locked credits. Cannot create credits beyond operator debits.
    function refundCredits(address account, uint256 amountMicro, bytes32 sessionId) external onlyOperator whenNotPaused {
        if (account == address(0)) revert ZeroAddress();
        if (amountMicro == 0) revert InvalidAmount();
        if (operatorDebitsMicro[account] < amountMicro) revert RefundExceedsDebit();
        _checkCreditCaps(account, amountMicro);

        operatorDebitsMicro[account] -= amountMicro;
        creditsMicro[account] += amountMicro;
        totalCreditsMicro += amountMicro;

        emit CreditsRefunded(account, msg.sender, amountMicro, sessionId);
    }

    function _checkCreditCaps(address account, uint256 addedCreditsMicro) internal view {
        uint256 newTotal = totalCreditsMicro + addedCreditsMicro;
        uint256 newAccountTotal = creditsMicro[account] + addedCreditsMicro;
        if (globalCreditCapMicro != 0 && newTotal > globalCreditCapMicro) revert CapExceeded();
        if (perAccountCreditCapMicro != 0 && newAccountTotal > perAccountCreditCapMicro) revert CapExceeded();
    }

    function _validateRate(uint256 rate) internal pure {
        if (rate == 0) revert InvalidRate();
    }

    function _safeTransferFrom(IERC20 token, address from, address to, uint256 value) internal {
        (bool ok, bytes memory data) = address(token).call(abi.encodeWithSelector(token.transferFrom.selector, from, to, value));
        if (!ok || (data.length != 0 && !abi.decode(data, (bool)))) revert TransferFromFailed();
    }
}

import { expect } from 'chai';
import { ethers } from 'hardhat';
import type { HardhatEthersSigner } from '@nomicfoundation/hardhat-ethers/signers';

const rate = ethers.parseEther('100'); // 100 G$ per USD
const sessionId = ethers.id('session-1');

type DeployedContract = any;

describe('AntSeedCreditVault', () => {
  async function deployFixture(): Promise<{
    owner: HardhatEthersSigner;
    operator: HardhatEthersSigner;
    alice: HardhatEthersSigner;
    bob: HardhatEthersSigner;
    token: DeployedContract;
    vault: DeployedContract;
  }> {
    const signers = await ethers.getSigners();
    const owner = signers[0]!;
    const operator = signers[1]!;
    const alice = signers[2]!;
    const bob = signers[3]!;

    const Token = await ethers.getContractFactory('MockGoodDollar');
    const token = (await Token.deploy()) as DeployedContract;

    const Vault = await ethers.getContractFactory('AntSeedCreditVault');
    const vault = (await Vault.deploy(await token.getAddress(), rate, owner.address)) as DeployedContract;

    await token.mint(alice.address, ethers.parseEther('1000'));
    await token.connect(alice).approve(await vault.getAddress(), ethers.MaxUint256);

    return { owner, operator, alice, bob, token, vault };
  }

  it('quotes and mints non-withdrawable compute credits from G$ deposits', async () => {
    const { alice, token, vault } = await deployFixture();

    expect(await vault.quoteCredits(ethers.parseEther('250'))).to.equal(2_500_000n);

    await expect(vault.connect(alice).deposit(ethers.parseEther('250'), alice.address))
      .to.emit(vault, 'Deposited')
      .withArgs(alice.address, alice.address, ethers.parseEther('250'), 2_500_000n, rate);

    expect(await vault.creditsMicro(alice.address)).to.equal(2_500_000n);
    expect(await vault.totalCreditsMicro()).to.equal(2_500_000n);
    expect(await token.balanceOf(await vault.getAddress())).to.equal(ethers.parseEther('250'));
  });

  it('enforces owner-only operators, caps and pause', async () => {
    const { owner, operator, alice, bob, vault } = await deployFixture();

    await expect(vault.connect(alice).setOperator(operator.address, true)).to.be.revertedWithCustomError(vault, 'NotOwner');
    await vault.connect(owner).setOperator(operator.address, true);
    expect(await vault.operators(operator.address)).to.equal(true);

    await vault.connect(owner).setCaps(1_000_000n, 800_000n);
    await expect(vault.connect(alice).deposit(ethers.parseEther('90'), alice.address)).to.be.revertedWithCustomError(
      vault,
      'CapExceeded',
    );

    await vault.connect(alice).deposit(ethers.parseEther('50'), alice.address); // $0.50
    await vault.connect(alice).deposit(ethers.parseEther('25'), bob.address); // $0.25

    await vault.connect(owner).setPaused(true);
    await expect(vault.connect(alice).deposit(ethers.parseEther('1'), alice.address)).to.be.revertedWithCustomError(
      vault,
      'Paused',
    );
  });

  it('lets operators spend and refund only existing debits', async () => {
    const { owner, operator, alice, vault } = await deployFixture();

    await vault.connect(owner).setOperator(operator.address, true);
    await vault.connect(alice).deposit(ethers.parseEther('200'), alice.address); // $2.00

    await expect(vault.connect(operator).spendCredits(alice.address, 1_200_000n, sessionId))
      .to.emit(vault, 'CreditsSpent')
      .withArgs(alice.address, operator.address, 1_200_000n, sessionId);

    expect(await vault.creditsMicro(alice.address)).to.equal(800_000n);
    expect(await vault.operatorDebitsMicro(alice.address)).to.equal(1_200_000n);

    await expect(vault.connect(operator).refundCredits(alice.address, 300_000n, sessionId))
      .to.emit(vault, 'CreditsRefunded')
      .withArgs(alice.address, operator.address, 300_000n, sessionId);

    expect(await vault.creditsMicro(alice.address)).to.equal(1_100_000n);
    expect(await vault.operatorDebitsMicro(alice.address)).to.equal(900_000n);
    await expect(vault.connect(operator).refundCredits(alice.address, 2_000_000n, sessionId)).to.be.revertedWithCustomError(
      vault,
      'RefundExceedsDebit',
    );
  });

  it('blocks non-operators from spending user credits', async () => {
    const { alice, bob, vault } = await deployFixture();
    await vault.connect(alice).deposit(ethers.parseEther('100'), alice.address);

    await expect(vault.connect(bob).spendCredits(alice.address, 1n, sessionId)).to.be.revertedWithCustomError(vault, 'NotOperator');
  });
});

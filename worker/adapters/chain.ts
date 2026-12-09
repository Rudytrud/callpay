import { Connection, Keypair, PublicKey, SystemProgram, Transaction, TransactionInstruction } from '@solana/web3.js';
import bs58 from 'bs58';
import type { Chain, PreparedTx, TxStatus } from '../../src/engine';

const MEMO_PROGRAM = new PublicKey('MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr');
const RENT_EXEMPT_MINIMUM = 890_880n;

/**
 * Signs and tracks SOL movements for the reward wallet.
 *
 * The reward wallet is the token's creator-fee recipient: the claim brings the fees into it and
 * payouts leave from it. The keypair lives only in this process; nothing here logs it.
 */
export class SolanaChain implements Chain {
  constructor(private readonly connection: Connection, private readonly wallet: Keypair) {}

  private async sdk() {
    // Official SDK: https://www.npmjs.com/package/@pump-fun/pump-sdk
    const { OnlinePumpSdk } = await import('@pump-fun/pump-sdk');
    return new OnlinePumpSdk(this.connection);
  }

  async claimableLamports(): Promise<bigint> {
    const balance = await (await this.sdk()).getCreatorVaultBalanceBothPrograms(this.wallet.publicKey);
    return BigInt(balance.toString());
  }

  async spendableLamports(): Promise<bigint> {
    const balance = BigInt(await this.connection.getBalance(this.wallet.publicKey, 'finalized'));
    return balance > RENT_EXEMPT_MINIMUM ? balance - RENT_EXEMPT_MINIMUM : 0n;
  }

  private async sign(instructions: TransactionInstruction[]): Promise<PreparedTx> {
    const { blockhash, lastValidBlockHeight } = await this.connection.getLatestBlockhash('finalized');
    const tx = new Transaction({ feePayer: this.wallet.publicKey, blockhash, lastValidBlockHeight }).add(...instructions);
    tx.sign(this.wallet);
    return { signature: bs58.encode(tx.signature!), lastValidBlockHeight, raw: tx.serialize() };
  }

  async prepareClaim(): Promise<PreparedTx> {
    const instructions = await (await this.sdk()).collectCoinCreatorFeeInstructions(this.wallet.publicKey, this.wallet.publicKey);
    if (instructions.length === 0) throw new Error('The SDK returned no claim instructions');
    return this.sign(instructions);
  }

  async preparePayout(transfers: { to: string; lamports: bigint }[], memo: string): Promise<PreparedTx> {
    const instructions: TransactionInstruction[] = [];
    for (const t of transfers) {
      const to = new PublicKey(t.to);
      if (!PublicKey.isOnCurve(to.toBytes())) throw new Error(`Recipient ${t.to} is not a wallet address`);
      if (to.equals(this.wallet.publicKey)) throw new Error('Refusing to pay the reward wallet itself');
      if (t.lamports <= 0n) throw new Error(`Non-positive amount for ${t.to}`);
      instructions.push(SystemProgram.transfer({ fromPubkey: this.wallet.publicKey, toPubkey: to, lamports: t.lamports }));
    }
    instructions.push(new TransactionInstruction({ programId: MEMO_PROGRAM, keys: [], data: Buffer.from(memo, 'utf8') }));
    return this.sign(instructions);
  }

  async submit(tx: PreparedTx): Promise<void> {
    await this.connection.sendRawTransaction(tx.raw, { skipPreflight: false, maxRetries: 5 });
  }

  /**
   * "confirmed" only once finalized, and "expired" only once the finalized block height has passed
   * the transaction's last valid height. Between the two the answer is "pending", so a
   * transaction that might still land is never signed again.
   */
  async status(signature: string, lastValidBlockHeight: number): Promise<TxStatus> {
    const res = await this.connection.getSignatureStatuses([signature], { searchTransactionHistory: true });
    const s = res.value[0];
    if (s) {
      if (s.err) return 'failed';
      return s.confirmationStatus === 'finalized' ? 'confirmed' : 'pending';
    }
    const height = await this.connection.getBlockHeight('finalized');
    return height > lastValidBlockHeight ? 'expired' : 'pending';
  }

  async claimedLamports(signature: string): Promise<bigint> {
    const tx = await this.connection.getTransaction(signature, { commitment: 'finalized', maxSupportedTransactionVersion: 0 });
    if (!tx?.meta) throw new Error(`Claim transaction ${signature} could not be loaded`);
    const keys = tx.transaction.message.getAccountKeys().staticAccountKeys;
    const index = keys.findIndex((k) => k.equals(this.wallet.publicKey));
    if (index < 0) throw new Error('Reward wallet is not part of the claim transaction');
    const net = BigInt(tx.meta.postBalances[index]) - BigInt(tx.meta.preBalances[index]);
    const feePaid = index === 0 ? BigInt(tx.meta.fee) : 0n;
    const claimed = net + feePaid;
    return claimed > 0n ? claimed : 0n;
  }
}

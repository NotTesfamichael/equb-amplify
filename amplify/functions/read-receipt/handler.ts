import type { AppSyncIdentityCognito, AppSyncResolverEvent } from 'aws-lambda';
import { GetObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { BedrockRuntimeClient, ConverseCommand, type ImageFormat } from '@aws-sdk/client-bedrock-runtime';
import { AnalyzeExpenseCommand, TextractClient } from '@aws-sdk/client-textract';
import { env } from '$amplify/env/read-receipt';
import type { ReceiptRead } from '../../../shared/model';
import { readFromExpense, type ExpenseField } from '../../../shared/receiptText';

// Reads a payment receipt screenshot (Telebirr, CBE Birr, CBE mobile banking,
// or a photo of a paper slip) with Amazon Nova on Amazon Bedrock and returns the
// fields the member then confirms. When Bedrock can't be used (this account is
// not yet allowed to call models), Amazon Textract's AnalyzeExpense reads it
// instead (JPG/PNG only). The member always sees and can edit the
// result before it is saved; nothing is saved here.

const s3 = new S3Client({});
const bedrock = new BedrockRuntimeClient({ region: env.BEDROCK_REGION });
const textract = new TextractClient({});

const MAX_BYTES = 5 * 1024 * 1024;
const FORMAT: Record<string, ImageFormat> = {
  'image/jpeg': 'jpeg',
  'image/jpg': 'jpeg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/gif': 'gif',
};

const SYSTEM = `You read Ethiopian payment receipts for an equb (rotating savings group) app.
The image is a screenshot or photo of a money transfer receipt: usually Telebirr, CBE Birr,
Commercial Bank of Ethiopia mobile banking, another Ethiopian bank, or a handwritten/paper slip.
Text may be in English or Amharic. Extract only what is printed on the receipt; never guess.
Answer by calling the record_receipt tool. Leave out any field you can't read.
- amount: the amount transferred in birr (ETB), as a number, without service fees.
- reference: the transaction ID / reference / receipt number exactly as printed.
- paidOn: the transaction date as YYYY-MM-DD in the Gregorian calendar. If the receipt shows an
  Ethiopian-calendar date, convert it.
- payer / payee: names or masked phone numbers as printed.
- method: "telebirr", "cbe" (any Commercial Bank of Ethiopia channel), "other" (another bank),
  or "cash" (a handwritten cash slip).
- confidence: "high" only if amount, reference and date are all clearly legible.
- notes: one short sentence if something looks wrong (e.g. failed transfer, cropped, edited).
If the image is not a payment receipt, give only confidence "low" and say so in notes.`;

// The model answers by calling this tool; its input is the read. Fields it
// can't read are left out (clean() turns them into null).
const TOOL_NAME = 'record_receipt';
const SCHEMA = {
  type: 'object',
  required: ['confidence'],
  properties: {
    amount: { type: 'number', description: 'Amount transferred in birr, without fees.' },
    reference: { type: 'string', description: 'Transaction ID / reference exactly as printed.' },
    paidOn: { type: 'string', description: 'Transaction date, YYYY-MM-DD, Gregorian.' },
    payer: { type: 'string' },
    payee: { type: 'string' },
    method: { type: 'string', enum: ['telebirr', 'cbe', 'cash', 'other'] },
    confidence: { type: 'string', enum: ['high', 'medium', 'low'] },
    notes: { type: 'string' },
  },
};

export const handler = async (event: AppSyncResolverEvent<{ receiptKey: string }>): Promise<ReceiptRead> => {
  const identity = event.identity as AppSyncIdentityCognito | null;
  if (!identity?.sub) throw new Error('Sign in first.');
  const key = event.arguments.receiptKey ?? '';
  if (!key.startsWith('receipts/') || key.includes('..')) throw new Error('That receipt upload is not valid.');

  const obj = await s3.send(new GetObjectCommand({ Bucket: env.EQUB_RECEIPTS_BUCKET_NAME, Key: key })).catch(() => null);
  if (!obj?.Body) throw new Error('The receipt upload was not found. Upload it again.');
  if ((obj.ContentLength ?? 0) > MAX_BYTES) throw new Error('The receipt image is larger than 5 MB.');
  const format = FORMAT[(obj.ContentType ?? '').toLowerCase()];
  if (!format) throw new Error('Upload the receipt as a JPG, PNG or WebP image.');
  const bytes = await obj.Body.transformToByteArray();

  const response = await bedrock
    .send(
      new ConverseCommand({
        modelId: env.RECEIPT_MODEL_ID,
        system: [{ text: SYSTEM }],
        messages: [{ role: 'user', content: [{ image: { format, source: { bytes } } }, { text: 'Read this receipt.' }] }],
        inferenceConfig: { maxTokens: 1000, temperature: 0 },
        toolConfig: {
          tools: [{ toolSpec: { name: TOOL_NAME, description: 'Record what the receipt says.', inputSchema: { json: SCHEMA } } }],
          toolChoice: { tool: { name: TOOL_NAME } },
        },
      }),
    )
    .catch((err) => {
      console.warn('Bedrock read failed, using Textract', (err as Error).name, (err as Error).message);
      return null;
    });
  if (!response) return readWithTextract(bytes, format);

  const input = response?.output?.message?.content?.find((b) => b.toolUse?.name === TOOL_NAME)?.toolUse?.input;
  if (!input || typeof input !== 'object') {
    console.error('no receipt read', response.stopReason);
    return emptyRead('We could not read this receipt. Enter the details yourself.');
  }
  return clean(input as Partial<ReceiptRead>);
};

async function readWithTextract(bytes: Uint8Array, format: ImageFormat): Promise<ReceiptRead> {
  // Thrown errors make the browser tell the member to type the fields in
  // themselves; the payment is then saved without a read attached.
  const fail = (err?: unknown) => {
    if (err) console.error('Textract read failed', err);
    return new Error('We could not read this receipt. Enter the details yourself.');
  };
  if (format !== 'png' && format !== 'jpeg') throw fail();
  const out = await textract.send(new AnalyzeExpenseCommand({ Document: { Bytes: bytes } })).catch((err) => {
    throw fail(err);
  });
  const doc = out.ExpenseDocuments?.[0];
  const fields: ExpenseField[] = (doc?.SummaryFields ?? []).map((f) => ({
    type: f.Type?.Text,
    label: f.LabelDetection?.Text,
    value: f.ValueDetection?.Text,
    confidence: f.ValueDetection?.Confidence,
  }));
  const lines = (doc?.Blocks ?? []).filter((b) => b.BlockType === 'LINE' && b.Text).map((b) => b.Text!);
  return clean(readFromExpense(fields, lines));
}

function emptyRead(notes: string): ReceiptRead {
  return { amount: null, reference: null, paidOn: null, payer: null, payee: null, method: null, confidence: 'low', notes };
}

function clean(r: Partial<ReceiptRead>): ReceiptRead {
  const s = (v: unknown, max = 80) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : null);
  const paidOn = s(r.paidOn, 10);
  return {
    amount: typeof r.amount === 'number' && Number.isFinite(r.amount) && r.amount > 0 ? Math.round(r.amount * 100) / 100 : null,
    reference: s(r.reference, 64),
    paidOn: paidOn && /^\d{4}-\d{2}-\d{2}$/.test(paidOn) ? paidOn : null,
    payer: s(r.payer),
    payee: s(r.payee),
    method: r.method && ['telebirr', 'cbe', 'cash', 'other'].includes(r.method) ? r.method : null,
    confidence: r.confidence === 'high' || r.confidence === 'medium' ? r.confidence : 'low',
    notes: s(r.notes, 200),
  };
}

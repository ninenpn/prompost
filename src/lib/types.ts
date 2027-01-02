import type { Permissions } from "@/lib/permissions";

export type PaymentStatus = "unpaid" | "confirmed" | "deposit" | "paid" | "declined";
export type EntityType = "company" | "individual";

export interface Client {
  needs4k?: boolean; // wants 4K final files (set on the client page)
  id: string;
  name: string;
  contactName?: string;
  phone?: string;
  colorTag: string; // tailwind color stem used for calendar column accent, e.g. "orange"
  paymentStatus: PaymentStatus;
  portalToken: string;
  billingName?: string; // name printed on quotations/invoices/receipts (company or person)
  nameEn?: string; // English name — source of the friendly link slug
  slug?: string; // public link: /<slug>
  portalEnabled: boolean; // false = link revoked (contract ended)
  address?: string; // printed on quotations/receipts as the buyer's address
  entityType: EntityType; // controls the taxId field's printed label
  taxId?: string; // "เลขทะเบียนนิติบุคคล" (company) or "เลขประจำตัวผู้เสียภาษี" (individual)
  priority: number; // owner-entered — for sorting by importance, no fixed meaning
  brandBrief?: string; // free text — brand guidelines/brief for editors
  brandImages: string[]; // reference images (logo, mood board, ...) — public URLs
  managerId?: string; // staff member responsible for this client
  category?: string; // "" = customer; else our own work (พร้อมโพส, Tradetalk, …): clips skip the client approval
  branchId?: string; // branch that looks after this client
  lifecycle?: "" | "active" | "finished" | "ended"; // set by hand; "" = worked out from the clips (lib/clientStatus)
  parentId?: string; // another business of the same customer (this one sits under the main client)
}

export type StaffRole = "owner" | "staff";

export interface Team {
  id: string;
  name: string;
  sortOrder: number;
}

export interface Branch {
  id: string;
  name: string;
  sortOrder: number;
}

export interface Staff {
  id: string;
  name: string;
  position: string;
  avatarColor: string;
  phone?: string;
  email?: string;
  hireDate?: string; // ISO date
  baseSalary?: number; // pay details are loaded only by listStaffWithPay / getOwnStaff
  role: StaffRole;
  permissions: Permissions;
  branchId?: string; // sees only this branch's clients; empty = every branch
  teamId?: string; // team the staff member belongs to
  positionId?: string; // picked from the positions list
  photoUrl?: string; // data URL, self-uploaded via /profile
  bankName?: string; // self-entered from /profile — for the owner's one-tap payout
  bankAccountNo?: string;
  bankAccountName?: string;
}

export type TaskType = string; // key of an entry in TaskSettings.types

export interface TaskTypeOption {
  key: string;
  label: string;
  color: string; // palette stem, see lib/colors
}

export interface TaskSettings {
  types: TaskTypeOption[];
  statusColors: Record<TaskStatus, string>;
}
export type TaskStatus = "todo" | "in_progress" | "review" | "done" | "waiting";
export type ContentCategory = "mass" | "royalty" | "sell";

export interface Task {
  id: string;
  clientId: string;
  title: string;
  type: TaskType;
  status: TaskStatus;
  assigneeId: string | null;
  scheduledDate: string; // ISO date — "วันที่ถ่าย"
  dueDate: string; // ISO date — "วันส่ง" (delivery to the client)
  editDate?: string | null; // ISO date — "วันตัดต่อ" (the day editors work on it)
  editorId?: string | null; // who edits it (assigneeId = responsible person who does QC / approves)
  editDifficulty?: number | null; // 1–5; undefined = hidden from this viewer
  notes?: string;
  footageUrl?: string; // Google Drive link — raw footage from the shoot
  refLink?: string; // Ref Link Video
  contentCategory?: ContentCategory; // Mass / Royalty / Sell
  hasScript?: boolean; // list screens: script exists (the text itself is not loaded)
  scriptText?: string; // typed in-app; **bold** / __underline__ markers, see ScriptEditor
  shots?: string[]; // free-typed, remembered/suggested across tasks
  equipment?: string[]; // free-typed, remembered/suggested across tasks
  postDate?: string; // ISO date — "วันที่โพส" (can be a future date = the planned post day)
  postBy?: "us" | "client"; // who posts it
  finalUrl?: string; // Google Drive link — final delivered video
  coverUrl?: string; // uploaded clip cover image — shown next to Final on the client link
  queueId?: string | null; // shoot batch (คิว) this clip belongs to
  shootOrder?: number | null; // order of shooting within the day
  shotById?: string | null; // who shot it
  shotTeamId?: string | null; // which team shot it
  revisionCount?: number; // how many times it was sent back (client or QC)
  revisionBrief?: string; // the latest revision brief
  startTime?: string; // "HH:mm" — optional, like Google Calendar's timed vs all-day
  endTime?: string; // "HH:mm"
}

export type LeaveType = "personal" | "sick" | "vacation";
export type LeaveStatus = "pending" | "approved" | "rejected";

export interface LeaveRequest {
  id: string;
  staffId: string;
  dateFrom: string; // ISO date
  dateTo: string; // ISO date
  leaveType: LeaveType;
  status: LeaveStatus;
  note?: string;
}

export interface PayrollEntry {
  id: string;
  staffId: string;
  periodMonth: string; // ISO date, first of the month
  baseSalary: number;
  bonus: number;
  deductions: number;
  paidAt: string | null; // ISO date, null = not yet paid
}

export interface QuotationItem {
  description: string;
  qty: number;
  unitPrice: number;
}

export type QuotationStatus = "draft" | "sent" | "accepted" | "rejected";

export interface Quotation {
  id: string;
  clientId: string;
  quoteNo: string;
  items: QuotationItem[];
  vatPercent: number;
  whtPercent: number;
  status: QuotationStatus;
  createdAt: string; // ISO date
  validUntil?: string; // ISO date — ยืนราคาถึง
  paymentNote?: string; // ช่องทางการชำระเงิน
  notes?: string;
  clientFeedback?: string; // client's requested changes, left via the share link
  fileUrl?: string; // set = an old quotation uploaded as a file instead of generated in-app
  shareToken: string; // /quote/:shareToken — public read + feedback link
  clientPackageId?: string | null; // billing round (package) this quotation prices
}

export interface Receipt {
  id: string;
  clientId: string;
  receiptNo: string;
  amount: number;
  createdAt: string; // ISO date
  notes?: string;
  invoiceId?: string; // invoice this receipt settles
  clientPackageId?: string; // billing round (client_packages row) this receipt pays down
  description?: string; // line item name printed on the receipt
  shareToken: string; // /receipt/:shareToken
}

export type InvoiceStatus = "unpaid" | "paid";

export interface Invoice {
  id: string;
  clientId: string;
  invoiceNo: string;
  items: QuotationItem[];
  vatPercent: number;
  whtPercent: number;
  status: InvoiceStatus;
  createdAt: string; // ISO date
  dueDate?: string; // ISO date — ครบกำหนดชำระ
  paymentNote?: string;
  notes?: string;
  shareToken: string; // /invoice/:shareToken
  clientPackageId?: string | null; // package purchase (round) this invoice belongs to
}

export interface RoundFile {
  id: string;
  clientId: string;
  clientPackageId: string;
  name: string;
  path: string;
  contentType?: string;
  sizeBytes?: number;
  createdAt: string;
}

export interface AgencySettings {
  name: string;
  address: string;
  phone: string;
  taxId: string;
  bankInfo: string;
  signatureUrl?: string;
  businessType?: "individual" | "company";
  ownerName?: string;
}

export type TransactionType = "income" | "expense";

export interface Transaction {
  id: string;
  type: TransactionType;
  category: string;
  amount: number;
  description?: string;
  slipUrl?: string; // where the file is stored (private): open it with slipLink(id)
  occurredAt: string; // ISO date
  occurredTime?: string; // "HH:mm" — optional time of the transfer
  receiptId?: string; // receipt issued for this entry (income)
  clientId?: string; // client this entry belongs to
}

export interface Package {
  id: string;
  name: string;
  description?: string;
  price: number;
  startDate?: string; // ISO date — package's own promo/validity window
  endDate?: string;
  clipCount: number; // tasks auto-created for a client when this package is assigned
}

export interface ClientPackage {
  id: string;
  clientId: string;
  packageId: string;
  assignedAt: string; // ISO date
  paymentStatus: PaymentStatus; // payment status of THIS purchase
  amount: number; // snapshot of the package price — this round's bill, doesn't change if the package price changes later
}

export interface ClientNote {
  id: string;
  clientId: string;
  note: string;
  noteDate: string; // ISO date — editable, for backdating
  createdAt: string; // ISO datetime — immutable, when the row was made
  deletedAt: string | null; // soft-delete — kept in a recoverable trash
  talkedBy?: string | null; // staff member who talked with the client
  images?: string[]; // attached pictures (public URLs)
}

export type ContractStatus = "draft" | "sent" | "signed";

export interface ContractClause {
  heading: string;
  body: string;
}

export interface ContractInstallment {
  label: string; // e.g. "งวดที่ 1 (มัดจำ)"
  percent: number;
  amount: number;
  due: string; // ISO date, "" = on signing
}

export interface ContractParty {
  name: string;
  address: string;
  taxId: string;
  phone: string;
}

export interface ContractTemplate {
  title: string;
  intro: string;
  clauses: ContractClause[];
  closing: string;
}

export type ContractKind = "client" | "monthly" | "freelance";
export type PaymentMode = "monthly" | "deposit" | "custom";

// kind-specific terms (monthly service agreement)
export interface ContractTerms {
  monthlyFee?: number;
  clipsPerMonth?: number;
  shootDaysPerMonth?: number;
  payDay?: number;
  noticeDays?: number;
  withholding?: boolean; // deduct 3% withholding tax
}

export interface Contract {
  id: string;
  contractNo: string;
  kind: ContractKind;
  clientId?: string;
  staffId?: string;
  termMonths?: number;
  paymentMode?: PaymentMode;
  terms: ContractTerms;
  clipCount?: number;
  pricePerClip?: number;
  renewedFrom?: string;
  estampRef?: string;
  status: ContractStatus;
  title: string;
  signDate: string; // ISO date
  startDate?: string;
  endDate?: string;
  packageName?: string;
  totalAmount: number;
  installments: ContractInstallment[];
  parties: { seller: ContractParty; client: ContractParty; bank?: string };
  intro: string;
  clauses: ContractClause[];
  closing: string;
  shareToken: string;
  sellerSignatureUrl?: string;
  clientSignerName?: string;
  clientSignatureUrl?: string;
  clientSignedAt?: string;
  clientSignIp?: string;
  contentHash?: string;
  createdAt: string;
}

// A shoot batch for one client ("คิว1") — shared date and crew.
export interface Queue {
  id: string;
  clientId: string;
  name: string;
  shootDate?: string; // ISO date
  editDate?: string; // default วันตัดต่อ for the queue's clips
  crew: string[]; // staff ids
  note?: string;
}

// A job title staff are assigned from; hideInternal hides internal-only data
// (e.g. how hard a clip is to edit) from people in it, such as outsourced editors.
export interface Position {
  id: string;
  name: string;
  sortOrder: number;
  hideInternal: boolean;
  ownOnly: boolean; // people in it see only their own clips ("งานของฉัน"), nothing else
}

// MC (presenter) profile synced from the Google Sheet; the local fields are ours.
export interface McProfile {
  id: string;
  sourceId: string;
  prefix?: string;
  fullName?: string;
  nickname: string;
  age?: string;
  height?: string;
  weight?: string;
  sheetRate?: string; // what the MC typed in the form (internal)
  phone?: string;
  lineId?: string;
  ig?: string;
  facebook?: string;
  character?: string;
  skills?: string;
  experience?: string;
  portfolio?: string;
  photoUrl?: string;
  extraPhotos: string[]; // first one overrides the synced photo
  rateOffer?: number | null; // the price we quote to clients
  notes?: string;
  hidden: boolean;
  syncedAt?: string;
}

export interface McPack {
  id: string;
  title: string;
  shareToken: string;
  mcIds: string[];
  show: Record<string, boolean>;
  enabled: boolean;
  createdAt: string;
}

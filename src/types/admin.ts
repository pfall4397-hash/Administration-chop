export type UserRole = 'client' | 'merchant' | 'courier' | 'admin';

export type AdminLevel = 'super_admin' | 'operations_admin' | 'finance_admin' | 'moderator' | 'analyst';

export type AdminPermission =
  | 'dashboard.read'
  | 'users.read'
  | 'users.write'
  | 'roles.validate'
  | 'shops.read'
  | 'shops.write'
  | 'products.read'
  | 'products.write'
  | 'categories.manage'
  | 'orders.read'
  | 'orders.write'
  | 'deliveries.manage'
  | 'payments.read'
  | 'payments.refund'
  | 'commissions.manage'
  | 'reports.manage'
  | 'notifications.send'
  | 'analytics.export'
  | 'audit.read'
  | 'settings.manage'
  | 'admins.manage'
  | 'storage.manage';

export type ProductCategory =
  | 'Mode & Wax'
  | 'Électronique'
  | 'Beauté & Soins'
  | 'Maison & Artisanat'
  | 'Alimentation'
  | 'Sport & Loisirs'
  | 'Services';

export const PRODUCT_CATEGORIES: ProductCategory[] = [
  'Mode & Wax',
  'Électronique',
  'Beauté & Soins',
  'Maison & Artisanat',
  'Alimentation',
  'Sport & Loisirs',
  'Services',
];

export type PaymentMethod = 'wave' | 'orange_money' | 'free_money' | 'card' | 'cod';
export type PaymentStatus = 'pending' | 'paid' | 'refunded' | 'failed';
export type PaymentRecordStatus = 'pending' | 'succeeded' | 'refunded' | 'failed';

export type OrderStatus =
  | 'pending'
  | 'confirmed'
  | 'preparing'
  | 'in_delivery'
  | 'delivered'
  | 'cancelled'
  | 'disputed'
  | 'refunded';

export type ReportStatus = 'open' | 'investigating' | 'resolved' | 'dismissed';
export type RoleRequestStatus = 'pending' | 'approved' | 'rejected';

export type AdminModuleId =
  | 'dashboard'
  | 'users'
  | 'clients'
  | 'merchants'
  | 'validations'
  | 'shops'
  | 'products'
  | 'categories'
  | 'orders'
  | 'couriers'
  | 'deliveries'
  | 'payments'
  | 'commissions'
  | 'subscriptions'
  | 'reports'
  | 'notifications'
  | 'analytics'
  | 'audit'
  | 'settings';

export interface UserProfile {
  uid: string;
  displayName: string;
  email?: string;
  phone?: string;
  role: UserRole;
  photoUrl?: string;
  city?: string;
  address?: string;
  themePreference?: 'light' | 'dark';
  blockedUserIds?: string[];
  likedProductIds?: string[];
  followedShopIds?: string[];
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface Shop {
  id: string;
  ownerId: string;
  name: string;
  description: string;
  logoUrl: string;
  bannerUrl?: string;
  category: string;
  phone: string;
  email: string;
  city: string;
  waveBusinessUrl?: string;
  isVerified: boolean;
  isActive: boolean;
  followersCount: number;
  rating?: number;
  totalSalesCount?: number;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface Product {
  id: string;
  shopId: string;
  ownerId: string;
  shopName: string;
  shopVerified?: boolean;
  title: string;
  description: string;
  price: number;
  stock: number;
  soldCount?: number;
  category: ProductCategory;
  mediaType: 'image' | 'video';
  imageUrl: string;
  imageUrls?: string[];
  videoUrl?: string;
  audioUrl?: string;
  likesCount: number;
  commentsCount: number;
  sharesCount: number;
  status: 'active' | 'out_of_stock' | 'archived';
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface OrderItem {
  productId: string;
  title: string;
  price: number;
  quantity: number;
  imageUrl: string;
}

export interface Order {
  id: string;
  buyerId: string;
  buyerName: string;
  buyerPhone: string;
  deliveryAddress: string;
  deliveryCity: string;
  deliveryLat?: number;
  deliveryLng?: number;
  shopId: string;
  shopOwnerId: string;
  shopName: string;
  courierId?: string;
  courierName?: string;
  items: OrderItem[];
  subtotal: number;
  deliveryFee: number;
  commissionAmount: number;
  totalAmount: number;
  paymentMethod: PaymentMethod;
  paymentStatus: PaymentStatus;
  paymentId?: string;
  orderStatus: OrderStatus;
  disputeReason?: string;
  hiddenByBuyer?: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface PaymentRecord {
  id: string;
  orderId: string;
  buyerId: string;
  shopId: string;
  shopOwnerId: string;
  method: PaymentMethod;
  amount: number;
  commissionAmount: number;
  currency: 'XOF';
  providerRef: string;
  maskedAccount?: string;
  status: PaymentRecordStatus;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface ReportRecord {
  id: string;
  reporterId: string;
  targetType: 'user' | 'shop' | 'product' | 'order';
  targetId: string;
  reason: string;
  status: ReportStatus;
  adminNote?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface NotificationItem {
  id: string;
  recipientId: string;
  senderId?: string;
  orderId?: string;
  title: string;
  body: string;
  type: 'order' | 'message' | 'payment' | 'system' | 'call';
  linkTab?: string;
  read: boolean;
  createdAt?: unknown;
}

export interface RoleChangeRequest {
  id: string;
  userId: string;
  userName: string;
  userEmail?: string;
  currentRole: 'client';
  requestedRole: 'merchant';
  shopName: string;
  motivation: string;
  status: RoleRequestStatus;
  adminNote?: string;
  reviewedBy?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface AdminRegistryEntry {
  uid: string;
  email?: string;
  createdAt?: unknown;
}

export type MerchantSubscriptionStatus = 'pending' | 'active' | 'expired' | 'suspended';
export type MerchantTrialStatus = 'active' | 'expired' | 'converted' | 'none';

export interface MerchantSubscription {
  merchantId: string;
  status: MerchantSubscriptionStatus;
  amount: number;
  currency: 'XOF';
  durationDays: number;
  startAt?: unknown;
  expiresAt?: unknown;
  nextPaymentAt?: unknown;
  lastPaymentId?: string | null;
  trialStatus: MerchantTrialStatus;
  trialDurationDays: number;
  trialStartAt?: unknown;
  trialEndAt?: unknown;
  hasUsedTrial: boolean;
  sentReminders?: string[];
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface SubscriptionPayment {
  id: string;
  merchantId: string;
  amount: number;
  currency: 'XOF';
  provider: 'wave';
  waveSessionId?: string | null;
  transactionId?: string | null;
  clientReference: string;
  status: 'pending' | 'succeeded' | 'failed' | 'cancelled';
  paidAt?: unknown;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface SubscriptionAuditLog {
  id: string;
  merchantId: string;
  adminId: string;
  adminEmail?: string;
  action: 'activate' | 'suspend' | 'extend_30d' | 'price_change';
  note?: string;
  previousStatus?: string;
  nextStatus?: string;
  previousPriceXof?: number;
  nextPriceXof?: number;
  createdAt?: unknown;
}

export interface AdminProfile {
  uid: string;
  email: string;
  name: string;
  photoUrl?: string;
  level: AdminLevel;
  permissions: AdminPermission[];
}

export interface AdminTeamMember {
  uid: string;
  email: string;
  displayName: string;
  level: AdminLevel;
  active: boolean;
  createdAt: string;
  createdBy: string;
}

export interface AuditLogEntry {
  id: string;
  actorUid: string;
  actorEmail: string;
  actorLevel: AdminLevel;
  action: string;
  module: string;
  targetType: string;
  targetId: string;
  summary: string;
  severity: 'info' | 'warning' | 'critical';
  createdAt: string;
}

export interface CategoryMetadata {
  id: string;
  name: string;
  description: string;
  slug: string;
  isFeatured: boolean;
  isVisible: boolean;
  sortOrder: number;
  updatedAt: string;
}

export interface GeneralSettings {
  platformName: string;
  supportEmail: string;
  supportPhone: string;
  defaultDeliveryFee: number;
  defaultCity: string;
  maintenanceMode: boolean;
  autoVerifyMerchants: boolean;
  allowNewRegistrations: boolean;
  maxImagesPerProduct: number;
  waveInstructions: string;
  updatedAt: string;
  updatedBy: string;
}

export interface StorageFileItem {
  name: string;
  path: string;
  isFolder: boolean;
  size: number;
  mimetype: string;
  createdAt: string;
  publicUrl: string | null;
}

export interface ServerConfigStatus {
  firebase: {
    projectId: string;
    databaseId: string;
    adminMode: 'service_account' | 'adc' | 'unavailable';
    bootstrapEmail: string;
  };
  supabase: {
    projectRef: string;
    origin: string | null;
    bucket: string;
    hasServiceRoleKey: boolean;
    hasAnonKey: boolean;
  };
}

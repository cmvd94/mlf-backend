export interface CreatePurchaseOrderItemDTO {
  _id?: string;
  itemId: string;
  godownId?: string;
  companyGodownId?: string;
  dcNo?: string;
  lotNo?: string;
  batchNo?: string;
  uomId: string;
  uomQuantity: number;
  actualQuantity: number;
  billedQuantity: number;
  rate: number;
  perId: string;
}

export interface CreatePurchaseOrderDTO {
  date: string;
  partyId: string;
  purchaseTypeId: string;
  companyGodownId: string;
  items: CreatePurchaseOrderItemDTO[];
  isGstBill?: boolean;
  gstPercentage?: number;
  notes?: string;

  // Optional legacy fields for backward compatibility
  godownId?: string;
  itemId?: string;
  dcNo?: string;
  lotNo?: string;
  batchNo?: string;
  uomId?: string;
  uomQuantity?: number;
  actualQuantity?: number;
  billedQuantity?: number;
  rate?: number;
  perId?: string;
}

export interface UpdatePurchaseOrderDTO {
  date?: string;
  partyId?: string;
  purchaseTypeId?: string;
  companyGodownId?: string;
  items?: CreatePurchaseOrderItemDTO[];
  isGstBill?: boolean;
  gstPercentage?: number;
  notes?: string;

  // Optional legacy fields for backward compatibility
  godownId?: string;
  itemId?: string;
  dcNo?: string;
  lotNo?: string;
  batchNo?: string;
  uomId?: string;
  uomQuantity?: number;
  actualQuantity?: number;
  billedQuantity?: number;
  rate?: number;
  perId?: string;
}

export interface GetPurchaseOrderListQueryDTO {
  page?: number;
  limit?: number;
  search?: string;
  partyId?: string;
  itemId?: string;
  purchaseTypeId?: string;
  godownId?: string;
  companyGodownId?: string;
  startDate?: string;
  endDate?: string;
  isGstBill?: boolean;
}

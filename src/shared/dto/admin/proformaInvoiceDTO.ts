export interface CreateProformaInvoiceItemDTO {
  itemId?: string;
  godownStockId?: string;
  godownId?: string;
  companyGodownId?: string;
  lotNo?: string;
  dcNo?: string;
  hsnCode?: string;
  uomId?: string;
  uomQuantity?: number;
  actualQuantity?: number;
  billedQuantity?: number;
  quantity?: number; // Fallback / alias for actualQuantity
  rate: number;
  perId?: string;
}

export interface CreateProformaInvoiceDTO {
  date: string;
  salesTypeId: string;
  partyId: string;
  invoiceNo?: string;
  dcNo?: string;
  companyGodownId?: string;
  items: CreateProformaInvoiceItemDTO[];
  isGstBill?: boolean;
  gstPercentage?: number;
  notes?: string;
  narration?: string;
}

export interface UpdateProformaInvoiceDTO {
  date?: string;
  salesTypeId?: string;
  partyId?: string;
  invoiceNo?: string;
  dcNo?: string;
  companyGodownId?: string;
  items?: CreateProformaInvoiceItemDTO[];
  isGstBill?: boolean;
  gstPercentage?: number;
  notes?: string;
  narration?: string;
}

export interface GetProformaInvoiceListQueryDTO {
  page?: number;
  limit?: number;
  search?: string;
  salesTypeId?: string;
  partyId?: string;
  godownId?: string;
  companyGodownId?: string;
  itemId?: string;
  isGstBill?: boolean;
  fromDate?: string;
  toDate?: string;
  startDate?: string;
  endDate?: string;
}

export interface GetAvailableStockForProformaInvoiceQueryDTO {
  godownId?: string;
  itemId?: string;
  search?: string;
  proformaInvoiceId?: string;
}

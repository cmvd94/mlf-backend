export interface CreateStockTransferSourceItemDTO {
  godownStockId: string;
  quantity: number;
  uomId?: string;
  uomQuantity?: number;
  perId?: string;
  rate?: number;
}

export interface CreateStockTransferDestinationItemDTO {
  itemId: string;
  godownId: string;
  dcNo: string;
  lotNo?: string;
  batchNo?: string;
  quantity: number;
  rate?: number;
  uomId?: string;
  uomQuantity?: number;
  perId?: string;
}

export interface CreateStockTransferDTO {
  date: string;
  sourceItems: CreateStockTransferSourceItemDTO[];
  destinationItems: CreateStockTransferDestinationItemDTO[];
  narration?: string;
  isGst?: boolean;
  generateDc?: boolean;
}

export interface UpdateStockTransferDTO {
  date?: string;
  sourceItems?: CreateStockTransferSourceItemDTO[];
  destinationItems?: CreateStockTransferDestinationItemDTO[];
  narration?: string;
  isGst?: boolean;
  generateDc?: boolean;
}

export interface GetStockTransferListQueryDTO {
  page?: number;
  limit?: number;
  fromDate?: string;
  toDate?: string;
  godownId?: string;
  search?: string;
  sourceItemId?: string;
  destinationItemId?: string;
  isGst?: boolean;
}

export interface GetAvailableStockQueryDTO {
  godownId?: string;
  itemId?: string;
  search?: string;
}

import { ProcessProgramType } from "@/domain/entities/admin/ProcessProgram";

export { ProcessProgramType };

export interface ProcessProgramPartyInfoDTO {
  godownId?: string;
  partyId?: string;
  name?: string;
  address?: string;
  state?: string;
  gstin?: string;
  phone?: string;
}

export interface KnittingSettingLineDTO {
  description: string;
  dia?: string;
  gauge?: string;
  loopLength?: string;
  value?: string;
  remarks?: string;
}

export interface KnittingDetailsDTO {
  godownId?: string;
  partyId?: string;
  knitterName?: string;
  address?: string;
  phone?: string;
  gstin?: string;
  orderNo?: string;
  fabricType?: string;
  color?: string;
}

export type ProcessDetailsDTO = KnittingDetailsDTO;
export type JobworkDetailsDTO = KnittingDetailsDTO;

export interface ProcessProgramItemDTO {
  itemId?: string;
  itemName: string;
  hsnCode?: string;
  uomId?: string;
  uomSymbol?: string;
  uomQuantity?: number;
  quantity: number;
  rate?: number;
  perId?: string;
  perSymbol?: string;
  amount?: number;
}

export interface CreateProcessProgramDTO {
  type?: ProcessProgramType;
  companyGodownId?: string;
  programNumber?: string;
  dcNumber?: string;
  date: string;
  isGst?: boolean;
  consignor?: ProcessProgramPartyInfoDTO;
  consignee?: ProcessProgramPartyInfoDTO;
  knittingDetails?: KnittingDetailsDTO;
  knittingSettings?: KnittingSettingLineDTO[];
  items?: ProcessProgramItemDTO[];
  vehicleNo?: string;
  narration?: string;
  stockTransferId?: string;
}

export interface UpdateProcessProgramDTO {
  type?: ProcessProgramType;
  companyGodownId?: string;
  programNumber?: string;
  dcNumber?: string;
  date?: string;
  isGst?: boolean;
  consignor?: ProcessProgramPartyInfoDTO;
  consignee?: ProcessProgramPartyInfoDTO;
  knittingDetails?: KnittingDetailsDTO;
  knittingSettings?: KnittingSettingLineDTO[];
  items?: ProcessProgramItemDTO[];
  vehicleNo?: string;
  narration?: string;
}

export interface GetProcessProgramListQueryDTO {
  type?: ProcessProgramType | string;
  page?: number;
  limit?: number;
  fromDate?: string;
  toDate?: string;
  godownId?: string;
  companyGodownId?: string;
  search?: string;
  isGst?: boolean | string;
  itemId?: string;
}

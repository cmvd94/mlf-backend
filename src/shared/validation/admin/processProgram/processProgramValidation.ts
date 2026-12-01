import { z } from "zod";
import { ProcessProgramType } from "@/domain/entities/admin/ProcessProgram";
import { validateDecimalPlaces } from "@/shared/utils/formatUtils";

export const ProcessProgramPartyInfoSchema = z.object({
  godownId: z.string().regex(/^[a-f\d]{24}$/i, "Invalid Godown ID").optional().nullable(),
  partyId: z.string().regex(/^[a-f\d]{24}$/i, "Invalid Party ID").optional().nullable(),
  name: z.string().trim().optional().default(""),
  address: z.string().trim().optional().default(""),
  state: z.string().trim().optional().default("TAMILNADU"),
  gstin: z.string().trim().optional().default(""),
  phone: z.string().trim().optional().default(""),
});

export const KnittingSettingLineSchema = z.object({
  description: z.string().trim().optional().default(""),
  dia: z.string().trim().optional().default(""),
  gauge: z.string().trim().optional().default(""),
  loopLength: z.string().trim().optional().default(""),
  value: z.string().trim().optional().default(""),
  remarks: z.string().trim().optional().default(""),
});

export const KnittingDetailsSchema = z.object({
  godownId: z.string().regex(/^[a-f\d]{24}$/i, "Invalid Godown ID").optional().nullable(),
  partyId: z.string().regex(/^[a-f\d]{24}$/i, "Invalid Party ID").optional().nullable(),
  knitterName: z.string().trim().optional().default(""),
  address: z.string().trim().optional().default(""),
  phone: z.string().trim().optional().default(""),
  gstin: z.string().trim().optional().default(""),
  orderNo: z.string().trim().optional().default(""),
  fabricType: z.string().trim().optional().default(""),
  color: z.string().trim().optional().default(""),
});

export const ProcessDetailsSchema = KnittingDetailsSchema;

export const ProcessProgramItemSchema = z.object({
  itemId: z.string().regex(/^[a-f\d]{24}$/i, "Invalid Item ID").optional().nullable(),
  itemName: z.string().trim().min(1, "Item description / name is required"),
  hsnCode: z.string().trim().optional().default(""),
  uomId: z.string().regex(/^[a-f\d]{24}$/i, "Invalid UOM ID").optional().nullable(),
  uomSymbol: z.string().trim().optional().default(""),
  uomQuantity: z
    .number()
    .min(0)
    .refine(
      (val) => validateDecimalPlaces(val, 3),
      "UOM quantity decimal places should not exceed 3"
    )
    .optional()
    .default(0),
  quantity: z
    .number()
    .positive("Quantity must be greater than 0")
    .refine(
      (val) => validateDecimalPlaces(val, 3),
      "Quantity decimal places should not exceed 3"
    ),
  rate: z
    .number()
    .min(0)
    .refine(
      (val) => validateDecimalPlaces(val, 2),
      "Rate decimal places should not exceed 2"
    )
    .optional()
    .default(0),
  perId: z.string().regex(/^[a-f\d]{24}$/i, "Invalid Per Unit ID").optional().nullable(),
  perSymbol: z.string().trim().optional().default(""),
  amount: z
    .number()
    .min(0)
    .refine(
      (val) => validateDecimalPlaces(val, 2),
      "Amount decimal places should not exceed 2"
    )
    .optional()
    .default(0),
});

export const CreateProcessProgramRouteSchema = z.object({
  body: z.object({
    type: z.nativeEnum(ProcessProgramType).optional().default(ProcessProgramType.DELIVERY_CHALLAN),
    companyGodownId: z.string().regex(/^[a-f\d]{24}$/i, "Invalid Company Godown ID").optional().nullable(),
    programNumber: z.string().trim().optional(),
    dcNumber: z.string().trim().optional(),
    date: z.string().min(1, "Date is required"),
    isGst: z.boolean().optional().default(false),
    consignor: ProcessProgramPartyInfoSchema.optional(),
    consignee: ProcessProgramPartyInfoSchema.optional(),
    knittingDetails: KnittingDetailsSchema.optional(),
    knittingSettings: z.array(KnittingSettingLineSchema).optional().default([]),
    items: z.array(ProcessProgramItemSchema).optional().default([]),
    vehicleNo: z.string().trim().optional().default(""),
    narration: z.string().trim().max(1000).optional().default(""),
    stockTransferId: z.string().regex(/^[a-f\d]{24}$/i, "Invalid Stock Transfer ID").optional().nullable(),
  }),
});

export const UpdateProcessProgramRouteSchema = z.object({
  params: z.object({
    id: z.string().regex(/^[a-f\d]{24}$/i, "Invalid Process Program ID"),
  }),
  body: z.object({
    type: z.nativeEnum(ProcessProgramType).optional(),
    companyGodownId: z.string().regex(/^[a-f\d]{24}$/i, "Invalid Company Godown ID").optional().nullable(),
    programNumber: z.string().trim().optional(),
    dcNumber: z.string().trim().optional(),
    date: z.string().optional(),
    isGst: z.boolean().optional(),
    consignor: ProcessProgramPartyInfoSchema.optional(),
    consignee: ProcessProgramPartyInfoSchema.optional(),
    knittingDetails: KnittingDetailsSchema.optional(),
    knittingSettings: z.array(KnittingSettingLineSchema).optional(),
    items: z.array(ProcessProgramItemSchema).optional(),
    vehicleNo: z.string().trim().optional(),
    narration: z.string().trim().max(1000).optional(),
  }),
});

export const DeleteProcessProgramRouteSchema = z.object({
  params: z.object({
    id: z.string().regex(/^[a-f\d]{24}$/i, "Invalid Process Program ID"),
  }),
});

export const GetProcessProgramByIdRouteSchema = z.object({
  params: z.object({
    id: z.string().regex(/^[a-f\d]{24}$/i, "Invalid Process Program ID"),
  }),
});

export const GetProcessProgramListRouteSchema = z.object({
  query: z.object({
    type: z.string().optional(),
    page: z.preprocess((val) => (val ? Number(val) : 1), z.number().int().min(1).default(1)),
    limit: z.preprocess((val) => (val ? Number(val) : 20), z.number().int().min(1).max(100).default(20)),
    fromDate: z.string().optional(),
    toDate: z.string().optional(),
    godownId: z.string().regex(/^[a-f\d]{24}$/i, "Invalid Godown ID").optional(),
    companyGodownId: z.string().regex(/^[a-f\d]{24}$/i, "Invalid Company Godown ID").optional(),
    search: z.string().trim().optional(),
    itemId: z.string().regex(/^[a-f\d]{24}$/i, "Invalid Item ID").optional(),
    isGst: z.preprocess((val) => {
      if (val === undefined || val === null || val === "") return undefined;
      if (val === "true" || val === true) return true;
      if (val === "false" || val === false) return false;
      return undefined;
    }, z.boolean().optional()),
  }),
});

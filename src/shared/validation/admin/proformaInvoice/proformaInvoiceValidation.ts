import { z } from "zod";
import { validateDecimalPlaces } from "@/shared/utils/formatUtils";

export const ProformaInvoiceItemSchema = z.preprocess(
  (data: any) => {
    if (data && typeof data === "object") {
      const actQty = data.actualQuantity ?? data.quantity;
      const bldQty = data.billedQuantity ?? data.quantity ?? actQty;
      data.actualQuantity = actQty;
      data.billedQuantity = bldQty;
      data.quantity = actQty;
    }
    return data;
  },
  z.object({
    godownStockId: z.string().regex(/^[a-f\d]{24}$/i, "Invalid Godown Stock ID").optional(),
    itemId: z.string().regex(/^[a-f\d]{24}$/i, "Invalid Item ID").optional(),
    godownId: z.string().regex(/^[a-f\d]{24}$/i, "Invalid Godown ID").optional(),
    companyGodownId: z.string().regex(/^[a-f\d]{24}$/i, "Invalid Company Godown ID").optional(),
    dcNo: z.string().trim().optional(),
    lotNo: z.string().trim().optional(),
    hsnCode: z.string().trim().optional(),
    uomId: z.string().regex(/^[a-f\d]{24}$/i, "Invalid UOM ID").optional(),
    uomQuantity: z
      .number()
      .positive("UOM quantity must be greater than 0")
      .refine(
        (val) => validateDecimalPlaces(val, 3),
        "UOM quantity decimal places should not exceed 3"
      )
      .optional(),
    actualQuantity: z
      .number()
      .positive("Actual quantity must be greater than 0")
      .refine(
        (val) => validateDecimalPlaces(val, 3),
        "Actual quantity decimal places should not exceed 3"
      ),
    billedQuantity: z
      .number()
      .positive("Billed quantity must be greater than 0")
      .refine(
        (val) => validateDecimalPlaces(val, 3),
        "Billed quantity decimal places should not exceed 3"
      ),
    quantity: z
      .number()
      .positive()
      .refine(
        (val) => validateDecimalPlaces(val, 3),
        "Quantity decimal places should not exceed 3"
      )
      .optional(),
    rate: z
      .number()
      .min(0, "Rate cannot be negative")
      .refine(
        (val) => validateDecimalPlaces(val, 2),
        "Rate decimal places should not exceed 2"
      ),
    perId: z.string().regex(/^[a-f\d]{24}$/i, "Invalid Per Unit ID").optional(),
  })
);

export const CreateProformaInvoiceRouteSchema = z.object({
  body: z.object({
    date: z.string().min(1, "Voucher date is required"),
    salesTypeId: z.string().regex(/^[a-f\d]{24}$/i, "Invalid Sales Type ID"),
    partyId: z.string().regex(/^[a-f\d]{24}$/i, "Invalid Party ID"),
    invoiceNo: z.string().trim().optional().default(""),
    dcNo: z.string().trim().optional().default(""),
    companyGodownId: z.string().regex(/^[a-f\d]{24}$/i, "Invalid Company Godown ID").optional(),
    items: z.array(ProformaInvoiceItemSchema).min(1, "At least one item is required for proforma invoice"),
    isGstBill: z.boolean().optional().default(false),
    gstPercentage: z.number().min(0).max(100).optional(),
    notes: z.string().trim().max(1000).optional(),
    narration: z.string().trim().max(1000).optional(),
  }),
});

export const UpdateProformaInvoiceRouteSchema = z.object({
  params: z.object({
    id: z.string().regex(/^[a-f\d]{24}$/i, "Invalid Proforma Invoice ID"),
  }),
  body: z.object({
    date: z.string().optional(),
    salesTypeId: z.string().regex(/^[a-f\d]{24}$/i, "Invalid Sales Type ID").optional(),
    partyId: z.string().regex(/^[a-f\d]{24}$/i, "Invalid Party ID").optional(),
    invoiceNo: z.string().trim().optional(),
    dcNo: z.string().trim().optional(),
    companyGodownId: z.string().regex(/^[a-f\d]{24}$/i, "Invalid Company Godown ID").optional(),
    items: z.array(ProformaInvoiceItemSchema).min(1, "At least one item is required").optional(),
    isGstBill: z.boolean().optional(),
    gstPercentage: z.number().min(0).max(100).optional(),
    notes: z.string().trim().max(1000).optional(),
    narration: z.string().trim().max(1000).optional(),
  }),
});

export const DeleteProformaInvoiceRouteSchema = z.object({
  params: z.object({
    id: z.string().regex(/^[a-f\d]{24}$/i, "Invalid Proforma Invoice ID"),
  }),
});

export const GetProformaInvoiceByIdRouteSchema = z.object({
  params: z.object({
    id: z.string().regex(/^[a-f\d]{24}$/i, "Invalid Proforma Invoice ID"),
  }),
});

export const GetProformaInvoiceListRouteSchema = z.object({
  query: z.object({
    page: z.preprocess((val) => (val ? Number(val) : 1), z.number().int().min(1).default(1)),
    limit: z.preprocess((val) => (val ? Number(val) : 20), z.number().int().min(1).max(100).default(20)),
    search: z.string().trim().optional(),
    salesTypeId: z.string().regex(/^[a-f\d]{24}$/i, "Invalid Sales Type ID").optional(),
    partyId: z.string().regex(/^[a-f\d]{24}$/i, "Invalid Party ID").optional(),
    godownId: z.string().regex(/^[a-f\d]{24}$/i, "Invalid Godown ID").optional(),
    companyGodownId: z.string().regex(/^[a-f\d]{24}$/i, "Invalid Company Godown ID").optional(),
    itemId: z.string().regex(/^[a-f\d]{24}$/i, "Invalid Item ID").optional(),
    isGstBill: z.preprocess((v) => v === "true" ? true : v === "false" ? false : v, z.boolean().optional()),
    fromDate: z.string().optional(),
    toDate: z.string().optional(),
    startDate: z.string().optional(),
    endDate: z.string().optional(),
  }),
});

export const GetAvailableStockForProformaInvoiceRouteSchema = z.object({
  query: z.object({
    godownId: z.string().regex(/^[a-f\d]{24}$/i, "Invalid Godown ID").optional(),
    itemId: z.string().regex(/^[a-f\d]{24}$/i, "Invalid Item ID").optional(),
    search: z.string().trim().optional(),
    proformaInvoiceId: z.string().regex(/^[a-f\d]{24}$/i, "Invalid Proforma Invoice ID").optional(),
  }),
});

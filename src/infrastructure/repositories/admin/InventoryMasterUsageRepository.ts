import { injectable } from "tsyringe";
import { Types } from "mongoose";
import { PartyModel } from "@/domain/entities/admin/Party";
import { PurchaseTypeModel } from "@/domain/entities/admin/PurchaseType";
import { SalesTypeModel } from "@/domain/entities/admin/SalesType";
import { UnitOfMeasurementModel } from "@/domain/entities/admin/UnitOfMeasurement";
import { PerUnitModel } from "@/domain/entities/admin/PerUnit";
import { ItemGroupModel } from "@/domain/entities/admin/ItemGroup";
import { ItemModel } from "@/domain/entities/admin/Item";
import { HsnCodeModel } from "@/domain/entities/admin/HsnCode";
import { PurchaseModel } from "@/domain/entities/admin/Purchase";
import { PurchaseOrderModel } from "@/domain/entities/admin/PurchaseOrder";
import { SaleModel } from "@/domain/entities/admin/Sale";
import { ProformaInvoiceModel } from "@/domain/entities/admin/ProformaInvoice";
import { CreditNoteModel } from "@/domain/entities/admin/CreditNote";
import { DebitNoteModel } from "@/domain/entities/admin/DebitNote";
import { StockTransferModel } from "@/domain/entities/admin/StockTransfer";
import { ProcessProgramModel } from "@/domain/entities/admin/ProcessProgram";
import { GodownStockModel } from "@/domain/entities/admin/GodownStock";

export type InventoryMasterType =
  | "party"
  | "purchaseType"
  | "salesType"
  | "uom"
  | "perUnit"
  | "itemGroup"
  | "item"
  | "hsnCode";

@injectable()
export class InventoryMasterUsageRepository {
  async isInUse(type: InventoryMasterType, id: string): Promise<boolean> {
    const objectId = new Types.ObjectId(id);
    const idValues = [objectId, id];
    const ref = (field: string) => ({ [field]: { $in: idValues } });
    const lineRef = (field: string) => ({ [`items.${field}`]: { $in: idValues } });
    const checks: Array<Promise<unknown>> = [];

    switch (type) {
      case "party":
        checks.push(
          PurchaseModel.exists(ref("partyId")), PurchaseOrderModel.exists(ref("partyId")),
          SaleModel.exists(ref("partyId")), ProformaInvoiceModel.exists(ref("partyId")),
          CreditNoteModel.exists(ref("partyId")), DebitNoteModel.exists(ref("partyId")),
          ProcessProgramModel.exists({ $or: [
            { "consignor.partyId": { $in: idValues } },
            { "consignee.partyId": { $in: idValues } },
            { "knittingDetails.partyId": { $in: idValues } },
          ] })
        );
        break;
      case "purchaseType":
        checks.push(
          PurchaseModel.exists(ref("purchaseTypeId")), PurchaseOrderModel.exists(ref("purchaseTypeId")),
          CreditNoteModel.exists(ref("purchaseTypeId"))
        );
        break;
      case "salesType":
        checks.push(
          SaleModel.exists(ref("salesTypeId")), ProformaInvoiceModel.exists(ref("salesTypeId")),
          DebitNoteModel.exists(ref("salesTypeId"))
        );
        break;
      case "uom":
      case "perUnit": {
        const field = type === "uom" ? "uomId" : "perId";
        const itemField = type === "uom" ? "defaultUomId" : "defaultPerId";
        checks.push(
          ItemModel.exists(ref(itemField)), PurchaseModel.exists({ $or: [ref(field), lineRef(field)] }),
          PurchaseOrderModel.exists({ $or: [ref(field), lineRef(field)] }),
          SaleModel.exists({ $or: [ref(field), lineRef(field)] }),
          ProformaInvoiceModel.exists({ $or: [ref(field), lineRef(field)] }),
          CreditNoteModel.exists({ $or: [ref(field), lineRef(field)] }),
          DebitNoteModel.exists({ $or: [ref(field), lineRef(field)] }),
          StockTransferModel.exists({ $or: [
            { [`sourceItems.${field}`]: { $in: idValues } },
            { [`destinationItems.${field}`]: { $in: idValues } },
          ] }),
          GodownStockModel.exists(ref(field))
        );
        if (type === "uom") {
          checks.push(ProcessProgramModel.exists({ "items.uomId": { $in: idValues } }));
        } else {
          checks.push(ProcessProgramModel.exists({ "items.perId": { $in: idValues } }));
        }
        break;
      }
      case "itemGroup":
        checks.push(ItemModel.exists(ref("itemGroupId")));
        break;
      case "item":
        checks.push(
          PurchaseModel.exists({ $or: [ref("itemId"), lineRef("itemId")] }),
          PurchaseOrderModel.exists({ $or: [ref("itemId"), lineRef("itemId")] }),
          SaleModel.exists({ $or: [ref("itemId"), lineRef("itemId")] }),
          ProformaInvoiceModel.exists({ $or: [ref("itemId"), lineRef("itemId")] }),
          CreditNoteModel.exists({ $or: [ref("itemId"), lineRef("itemId")] }),
          DebitNoteModel.exists({ $or: [ref("itemId"), lineRef("itemId")] }),
          StockTransferModel.exists({ $or: [
            { "sourceItems.itemId": { $in: idValues } },
            { "destinationItems.itemId": { $in: idValues } },
          ] }),
          ProcessProgramModel.exists({ "items.itemId": { $in: idValues } }),
          GodownStockModel.exists(ref("itemId"))
        );
        break;
      case "hsnCode":
        checks.push(ItemModel.exists(ref("hsnCodeId")));
        break;
    }

    const results = await Promise.all(checks);
    return results.some(Boolean);
  }
}

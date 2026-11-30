import { injectable } from "tsyringe";
import { ProformaInvoice, ProformaInvoiceModel } from "@/domain/entities/admin/ProformaInvoice";
import {
  ERROR_CODES,
  ERROR_MESSAGES,
} from "@/shared/constants/errorCodesMessages";
import HttpException from "@/shared/exceptions/HttpException";
import { generateObjectId } from "@/shared/utils/generateObjectId";
import { ClientSession, Types } from "mongoose";

@injectable()
export class ProformaInvoiceRepository {
  async createProformaInvoice(
    data: Partial<ProformaInvoice>,
    session?: ClientSession
  ): Promise<Types.ObjectId> {
    try {
      const created = await ProformaInvoiceModel.create([data], { session });
      if (!created || created.length === 0) {
        throw new HttpException(
          500,
          ERROR_MESSAGES.INTERNAL_SERVER_ERROR,
          ERROR_CODES.INTERNAL_SERVER_ERROR
        );
      }
      return created[0]._id;
    } catch (error: any) {
      if (error?.code === 11000) {
        if (error.keyPattern?.proformaInvoiceNumber) {
          throw new HttpException(
            409,
            ERROR_MESSAGES.PROFORMA_INVOICE_NUMBER_ALREADY_EXISTS,
            ERROR_CODES.PROFORMA_INVOICE_NUMBER_ALREADY_EXISTS
          );
        }
      }
      if (error instanceof HttpException) throw error;
      throw new Error(`[PROFORMA INVOICE REPOSITORY]: Error creating Proforma Invoice: ${error}`);
    }
  }

  async getProformaInvoiceById(id: string | Types.ObjectId) {
    const objectId = typeof id === "string" ? generateObjectId(id) : id;
    return await ProformaInvoiceModel.findOne({ _id: objectId, isDeleted: false })
      .populate("salesTypeId", "name code")
      .populate("partyId")
      .populate("companyGodownId", "godownId name type country zone state district pincode")
      .populate("items.itemId", "name itemCode itemGroupId defaultUomId defaultPerId hsnCode")
      .populate("items.godownId", "godownId name type country zone state district pincode")
      .populate("items.companyGodownId", "godownId name type country zone state district pincode")
      .populate("items.uomId", "name symbol")
      .populate("items.perId", "name symbol multiplier")
      .populate("items.godownStockId", "dcNo lotNo currentStock uomQuantity rate")
      .populate("createdBy", "name phoneNumber")
      .populate("updatedBy", "name phoneNumber")
      .lean();
  }

  async getProformaInvoiceList(query: any = {}, page: number = 1, limit: number = 20) {
    const finalQuery = { ...query, isDeleted: false };
    const skip = (page - 1) * limit;

    const [proformaInvoices, totalCount] = await Promise.all([
      ProformaInvoiceModel.find(finalQuery)
        .populate("salesTypeId", "name code")
        .populate("partyId", "name partyCode phoneNumber email address gstin")
        .populate("companyGodownId", "godownId name type")
        .populate("items.itemId", "name itemCode hsnCode")
        .populate("items.godownId", "godownId name type")
        .populate("items.uomId", "name symbol")
        .populate("items.perId", "name symbol multiplier")
        .populate("createdBy", "name")
        .sort({ date: -1, createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .lean(),
      ProformaInvoiceModel.countDocuments(finalQuery),
    ]);

    return {
      proformaInvoices,
      totalCount,
      totalPages: Math.ceil(totalCount / limit) || 1,
      currentPage: page,
    };
  }

  async updateProformaInvoice(
    id: string | Types.ObjectId,
    data: any,
    session?: ClientSession
  ) {
    const objectId = typeof id === "string" ? generateObjectId(id) : id;
    const updated = await ProformaInvoiceModel.findOneAndUpdate(
      { _id: objectId, isDeleted: false },
      { $set: data },
      { new: true, session }
    );
    if (!updated) {
      throw new HttpException(
        404,
        ERROR_MESSAGES.PROFORMA_INVOICE_NOT_FOUND,
        ERROR_CODES.PROFORMA_INVOICE_NOT_FOUND
      );
    }
    return updated;
  }

  async deleteProformaInvoice(
    id: string | Types.ObjectId,
    adminId: string | Types.ObjectId,
    session?: ClientSession
  ) {
    const objectId = typeof id === "string" ? generateObjectId(id) : id;
    const adminObjectId = typeof adminId === "string" ? generateObjectId(adminId) : adminId;

    const updated = await ProformaInvoiceModel.findOneAndUpdate(
      { _id: objectId, isDeleted: false },
      {
        $set: {
          isDeleted: true,
          deletedAt: new Date(),
          deletedBy: adminObjectId as any,
          isActive: false,
        },
      },
      { new: true, session }
    );

    if (!updated) {
      throw new HttpException(
        404,
        ERROR_MESSAGES.PROFORMA_INVOICE_NOT_FOUND,
        ERROR_CODES.PROFORMA_INVOICE_NOT_FOUND
      );
    }
    return updated;
  }
}

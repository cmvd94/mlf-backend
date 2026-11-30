import { injectable } from "tsyringe";
import {
  ProcessProgram,
  ProcessProgramModel,
  ProcessProgramType,
} from "@/domain/entities/admin/ProcessProgram";
import {
  ERROR_CODES,
  ERROR_MESSAGES,
} from "@/shared/constants/errorCodesMessages";
import HttpException from "@/shared/exceptions/HttpException";
import { generateObjectId } from "@/shared/utils/generateObjectId";
import { ClientSession, Types } from "mongoose";

@injectable()
export class ProcessProgramRepository {
  async createProcessProgram(
    data: Partial<ProcessProgram>,
    session?: ClientSession
  ): Promise<Types.ObjectId> {
    try {
      const created = await ProcessProgramModel.create([data], { session });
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
        if (error.keyPattern?.programNumber || error.keyPattern?.dcNumber) {
          throw new HttpException(
            409,
            "Program / DC number already exists",
            ERROR_CODES.DC_NUMBER_ALREADY_EXISTS
          );
        }
      }
      if (error instanceof HttpException) throw error;
      throw new Error(`[PROCESS PROGRAM REPOSITORY]: Error creating ProcessProgram: ${error}`);
    }
  }

  // Alias for backward compatibility
  async createDeliveryChallan(
    data: Partial<ProcessProgram>,
    session?: ClientSession
  ): Promise<Types.ObjectId> {
    return this.createProcessProgram(data, session);
  }

  async getProcessProgramById(id: string | Types.ObjectId) {
    const objectId = typeof id === "string" ? generateObjectId(id) : id;
    return await ProcessProgramModel.findOne({ _id: objectId, isDeleted: false })
      .populate("stockTransferId", "transferNumber date")
      .populate("consignor.godownId", "godownId name type country zone state district pincode address gstin phoneNumber")
      .populate("consignee.godownId", "godownId name type country zone state district pincode address gstin phoneNumber")
      .populate("consignee.partyId", "partyCode partyName address state gstin phoneNumber")
      .populate("knittingDetails.godownId", "godownId name type country zone state district pincode address gstin phoneNumber")
      .populate("knittingDetails.partyId", "partyCode partyName address state gstin phoneNumber")
      .populate("items.itemId", "name itemCode itemGroupId defaultUomId defaultPerId hsnCode")
      .populate("items.uomId", "name symbol")
      .populate("items.perId", "name symbol multiplier")
      .populate("createdBy", "name phoneNumber")
      .lean();
  }

  // Alias for backward compatibility
  async getDeliveryChallanById(id: string | Types.ObjectId) {
    return this.getProcessProgramById(id);
  }

  async getProcessProgramList(query: any = {}, page: number = 1, limit: number = 20) {
    const finalQuery = { ...query, isDeleted: false };
    const skip = (page - 1) * limit;

    const [programs, totalCount] = await Promise.all([
      ProcessProgramModel.find(finalQuery)
        .populate("stockTransferId", "transferNumber date")
        .populate("consignor.godownId", "godownId name type country zone state district pincode address gstin phoneNumber")
        .populate("consignee.godownId", "godownId name type country zone state district pincode address gstin phoneNumber")
        .populate("consignee.partyId", "partyCode partyName address state gstin phoneNumber")
        .populate("knittingDetails.godownId", "godownId name type country zone state district pincode address gstin phoneNumber")
        .populate("knittingDetails.partyId", "partyCode partyName address state gstin phoneNumber")
        .populate("items.itemId", "name itemCode hsnCode")
        .populate("items.uomId", "name symbol")
        .populate("items.perId", "name symbol multiplier")
        .populate("createdBy", "name")
        .sort({ date: -1, createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .lean(),
      ProcessProgramModel.countDocuments(finalQuery),
    ]);

    return {
      challans: programs,
      programs,
      totalCount,
      totalPages: Math.ceil(totalCount / limit) || 1,
      currentPage: page,
    };
  }

  // Alias for backward compatibility
  async getDeliveryChallanList(query: any = {}, page: number = 1, limit: number = 20) {
    return this.getProcessProgramList(query, page, limit);
  }

  async updateProcessProgram(
    id: string | Types.ObjectId,
    data: any,
    session?: ClientSession
  ) {
    const objectId = typeof id === "string" ? generateObjectId(id) : id;
    const updated = await ProcessProgramModel.findOneAndUpdate(
      { _id: objectId, isDeleted: false },
      { $set: data },
      { new: true, session }
    );
    if (!updated) {
      throw new HttpException(
        404,
        "Process program not found",
        ERROR_CODES.DELIVERY_CHALLAN_NOT_FOUND
      );
    }
    return updated;
  }

  // Alias for backward compatibility
  async updateDeliveryChallan(
    id: string | Types.ObjectId,
    data: any,
    session?: ClientSession
  ) {
    return this.updateProcessProgram(id, data, session);
  }

  async deleteProcessProgram(
    id: string | Types.ObjectId,
    adminId: string | Types.ObjectId,
    session?: ClientSession
  ) {
    const objectId = typeof id === "string" ? generateObjectId(id) : id;
    const adminObjectId = typeof adminId === "string" ? generateObjectId(adminId) : adminId;

    const updated = await ProcessProgramModel.findOneAndUpdate(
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
        "Process program not found",
        ERROR_CODES.DELIVERY_CHALLAN_NOT_FOUND
      );
    }
    return updated;
  }

  // Alias for backward compatibility
  async deleteDeliveryChallan(
    id: string | Types.ObjectId,
    adminId: string | Types.ObjectId,
    session?: ClientSession
  ) {
    return this.deleteProcessProgram(id, adminId, session);
  }

  async findByStockTransferId(
    stockTransferId: string | Types.ObjectId,
    session?: ClientSession
  ) {
    const transferObjectId = typeof stockTransferId === "string" ? generateObjectId(stockTransferId) : stockTransferId;
    return await ProcessProgramModel.findOne(
      { stockTransferId: transferObjectId, isDeleted: false },
      null,
      { session }
    );
  }

  async softDeleteByStockTransferId(
    stockTransferId: string | Types.ObjectId,
    adminId: string | Types.ObjectId,
    session?: ClientSession
  ) {
    const transferObjectId = typeof stockTransferId === "string" ? generateObjectId(stockTransferId) : stockTransferId;
    const adminObjectId = typeof adminId === "string" ? generateObjectId(adminId) : adminId;

    await ProcessProgramModel.updateMany(
      { stockTransferId: transferObjectId, isDeleted: false },
      {
        $set: {
          isDeleted: true,
          deletedAt: new Date(),
          deletedBy: adminObjectId as any,
          isActive: false,
        },
      },
      { session }
    );
  }
}

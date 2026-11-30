import { injectable } from "tsyringe";
import { GodownStock, GodownStockModel, StockSourceType } from "@/domain/entities/admin/GodownStock";
import { generateObjectId } from "@/shared/utils/generateObjectId";
import { roundAmount, roundQuantity, roundRate } from "@/shared/utils/formatUtils";
import { ClientSession, Types } from "mongoose";

export interface CreateBatchStockParams {
  godownId: string | Types.ObjectId;
  companyGodownId: string | Types.ObjectId;
  itemId: string | Types.ObjectId;
  dcNo?: string;
  lotNo?: string;
  batchNo?: string;
  currentStock: number;
  initialStock?: number;
  rate?: number;
  amount?: number;
  uomId?: string | Types.ObjectId;
  uomQuantity?: number;
  perId?: string | Types.ObjectId;
  purchaseId?: string | Types.ObjectId;
  purchaseItemId?: string | Types.ObjectId;
  creditNoteId?: string | Types.ObjectId;
  creditNoteItemId?: string | Types.ObjectId;
  stockTransferId?: string | Types.ObjectId;
  sourceType?: StockSourceType;
  createdBy?: string | Types.ObjectId;
  updatedBy?: string | Types.ObjectId;
}

@injectable()
export class GodownStockRepository {
  /**
   * Creates a new GodownStock doc for a specific item, batch, and godown.
   */
  async createBatchStock(params: CreateBatchStockParams, session?: ClientSession): Promise<GodownStock> {
    const docData: any = {
      godownId: typeof params.godownId === "string" ? generateObjectId(params.godownId) : params.godownId,
      companyGodownId: typeof params.companyGodownId === "string" ? generateObjectId(params.companyGodownId) : params.companyGodownId,
      itemId: typeof params.itemId === "string" ? generateObjectId(params.itemId) : params.itemId,
      dcNo: (params.dcNo || params.batchNo || "").trim(),
      lotNo: (params.lotNo || "").trim(),
      currentStock: roundQuantity(params.currentStock),
      initialStock: params.initialStock !== undefined ? roundQuantity(params.initialStock) : roundQuantity(params.currentStock),
      uomQuantity: params.uomQuantity !== undefined ? roundQuantity(params.uomQuantity) : 1,
      sourceType: params.sourceType || StockSourceType.PURCHASE,
      isActive: true,
      isDeleted: false,
    };

    if (params.rate !== undefined) {
      docData.rate = roundAmount(params.rate);
    }
    if (params.uomId) {
      docData.uomId = typeof params.uomId === "string" ? generateObjectId(params.uomId) : params.uomId;
    }
    if (params.perId) {
      docData.perId = typeof params.perId === "string" ? generateObjectId(params.perId) : params.perId;
    }
    if (params.purchaseId) {
      docData.purchaseId = typeof params.purchaseId === "string" ? generateObjectId(params.purchaseId) : params.purchaseId;
    }
    if (params.purchaseItemId) {
      docData.purchaseItemId = typeof params.purchaseItemId === "string" ? generateObjectId(params.purchaseItemId) : params.purchaseItemId;
    }
    if (params.creditNoteId) {
      docData.creditNoteId = typeof params.creditNoteId === "string" ? generateObjectId(params.creditNoteId) : params.creditNoteId;
    }
    if (params.creditNoteItemId) {
      docData.creditNoteItemId = typeof params.creditNoteItemId === "string" ? generateObjectId(params.creditNoteItemId) : params.creditNoteItemId;
    }
    if (params.stockTransferId) {
      docData.stockTransferId = typeof params.stockTransferId === "string" ? generateObjectId(params.stockTransferId) : params.stockTransferId;
    }
    if (params.createdBy) {
      docData.createdBy = typeof params.createdBy === "string" ? generateObjectId(params.createdBy) : params.createdBy;
    }
    if (params.updatedBy) {
      docData.updatedBy = typeof params.updatedBy === "string" ? generateObjectId(params.updatedBy) : params.updatedBy;
    }

    const created = await GodownStockModel.create([docData], { session });
    return created[0].toObject();
  }

  /**
   * Updates an existing GodownStock doc in place.
   */
  async updateBatchStock(
    id: string | Types.ObjectId,
    updateData: Record<string, any>,
    session?: ClientSession
  ): Promise<GodownStock | null> {
    const stockObjectId = typeof id === "string" ? generateObjectId(id) : id;
    const sanitizedUpdate = { ...updateData };
    if (sanitizedUpdate.currentStock !== undefined) {
      sanitizedUpdate.currentStock = roundQuantity(sanitizedUpdate.currentStock);
    }
    if (sanitizedUpdate.initialStock !== undefined) {
      sanitizedUpdate.initialStock = roundQuantity(sanitizedUpdate.initialStock);
    }
    if (sanitizedUpdate.uomQuantity !== undefined) {
      sanitizedUpdate.uomQuantity = roundQuantity(sanitizedUpdate.uomQuantity);
    }
    if (sanitizedUpdate.rate !== undefined) {
      sanitizedUpdate.rate = roundAmount(sanitizedUpdate.rate);
    }

    return await GodownStockModel.findByIdAndUpdate(
      stockObjectId,
      { $set: sanitizedUpdate },
      { new: true, session }
    ).lean();
  }

  /**
   * Decreases stock for a specific GodownStock doc by batch reference.
   * Ensures atomic operation, verifies stock sufficiency, and rounds quantities to 3 decimal places.
   */
  async decreaseStock(
    godownStockId: string | Types.ObjectId,
    quantity: number,
    adminId?: string | Types.ObjectId,
    session?: ClientSession,
    uomQuantity?: number
  ): Promise<GodownStock | null> {
    const stockObjectId = typeof godownStockId === "string" ? generateObjectId(godownStockId) : godownStockId;
    const adminObjectId = adminId ? (typeof adminId === "string" ? generateObjectId(adminId) : adminId) : undefined;

    const roundedQty = roundQuantity(quantity);
    const roundedUomQty = uomQuantity !== undefined ? roundQuantity(uomQuantity) : undefined;

    const filter: any = {
      _id: stockObjectId,
      currentStock: { $gte: roundedQty },
      isDeleted: false,
    };
    if (roundedUomQty !== undefined && roundedUomQty > 0) {
      filter.uomQuantity = { $gte: roundedUomQty };
    }

    const setFields: Record<string, any> = {
      currentStock: {
        $round: [{ $subtract: ["$currentStock", roundedQty] }, 3],
      },
    };
    if (roundedUomQty !== undefined && roundedUomQty > 0) {
      setFields.uomQuantity = {
        $round: [{ $subtract: [{ $ifNull: ["$uomQuantity", 0] }, roundedUomQty] }, 3],
      };
    }
    if (adminObjectId) {
      setFields.updatedBy = adminObjectId;
    }

    const updated = await GodownStockModel.findOneAndUpdate(
      filter,
      [{ $set: setFields }],
      { new: true, session }
    ).lean();

    if (updated) {
      if (updated.currentStock !== undefined) updated.currentStock = roundQuantity(updated.currentStock);
      if (updated.uomQuantity !== undefined) updated.uomQuantity = roundQuantity(updated.uomQuantity);
    }
    return updated;
  }

  /**
   * Increases stock for a specific GodownStock doc (e.g. transfer return or revert).
   */
  async increaseStock(
    godownStockId: string | Types.ObjectId,
    quantity: number,
    adminId?: string | Types.ObjectId,
    session?: ClientSession,
    uomQuantity?: number
  ): Promise<GodownStock | null> {
    const stockObjectId = typeof godownStockId === "string" ? generateObjectId(godownStockId) : godownStockId;
    const adminObjectId = adminId ? (typeof adminId === "string" ? generateObjectId(adminId) : adminId) : undefined;

    const roundedQty = roundQuantity(quantity);
    const roundedUomQty = uomQuantity !== undefined ? roundQuantity(uomQuantity) : undefined;

    const setFields: Record<string, any> = {
      currentStock: {
        $round: [{ $add: ["$currentStock", roundedQty] }, 3],
      },
      isActive: true,
    };
    if (roundedUomQty !== undefined && roundedUomQty > 0) {
      setFields.uomQuantity = {
        $round: [{ $add: [{ $ifNull: ["$uomQuantity", 0] }, roundedUomQty] }, 3],
      };
    }
    if (adminObjectId) {
      setFields.updatedBy = adminObjectId;
    }

    const updated = await GodownStockModel.findOneAndUpdate(
      { _id: stockObjectId, isDeleted: false },
      [{ $set: setFields }],
      { new: true, session }
    ).lean();

    if (updated) {
      if (updated.currentStock !== undefined) updated.currentStock = roundQuantity(updated.currentStock);
      if (updated.uomQuantity !== undefined) updated.uomQuantity = roundQuantity(updated.uomQuantity);
    }
    return updated;
  }

  /**
   * Adjusts stock and uomQuantity for a specific GodownStock doc atomically.
   * actualDelta: positive increases stock (revert), negative decreases stock (deduct).
   * uomDelta: positive increases uomQuantity (revert), negative decreases uomQuantity (deduct).
   */
  async adjustBatchStock(
    godownStockId: string | Types.ObjectId,
    actualDelta: number,
    adminId?: string | Types.ObjectId,
    session?: ClientSession,
    uomDelta?: number
  ): Promise<GodownStock | null> {
    const stockObjectId = typeof godownStockId === "string" ? generateObjectId(godownStockId) : godownStockId;
    const adminObjectId = adminId ? (typeof adminId === "string" ? generateObjectId(adminId) : adminId) : undefined;

    const roundedActualDelta = roundQuantity(actualDelta);
    const roundedUomDelta = uomDelta !== undefined ? roundQuantity(uomDelta) : undefined;

    if (roundedActualDelta === 0 && (roundedUomDelta === undefined || roundedUomDelta === 0)) {
      const query = GodownStockModel.findById(stockObjectId);
      if (session) query.session(session);
      const res = await query.lean();
      if (res) {
        if (res.currentStock !== undefined) res.currentStock = roundQuantity(res.currentStock);
        if (res.uomQuantity !== undefined) res.uomQuantity = roundQuantity(res.uomQuantity);
      }
      return res;
    }

    const filter: any = {
      _id: stockObjectId,
      isDeleted: false,
    };

    // If deducting actual stock, ensure sufficient currentStock in DB
    if (roundedActualDelta < 0) {
      filter.currentStock = { $gte: Math.abs(roundedActualDelta) };
    }

    // If deducting UOM, ensure sufficient uomQuantity in DB
    if (roundedUomDelta !== undefined && roundedUomDelta < 0) {
      filter.uomQuantity = { $gte: Math.abs(roundedUomDelta) };
    }

    const setFields: Record<string, any> = {};
    if (roundedActualDelta !== 0) {
      setFields.currentStock = {
        $round: [{ $add: ["$currentStock", roundedActualDelta] }, 3],
      };
    }
    if (roundedUomDelta !== undefined && roundedUomDelta !== 0) {
      setFields.uomQuantity = {
        $round: [{ $add: [{ $ifNull: ["$uomQuantity", 0] }, roundedUomDelta] }, 3],
      };
    }
    if (adminObjectId) {
      setFields.updatedBy = adminObjectId;
    }
    // If returning actual stock, reactivate the batch if it was deactivated
    if (roundedActualDelta > 0) {
      setFields.isActive = true;
    }

    const updated = await GodownStockModel.findOneAndUpdate(
      filter,
      [{ $set: setFields }],
      { new: true, session }
    ).lean();

    if (updated) {
      if (updated.currentStock !== undefined) updated.currentStock = roundQuantity(updated.currentStock);
      if (updated.uomQuantity !== undefined) updated.uomQuantity = roundQuantity(updated.uomQuantity);
    }
    return updated;
  }

  /**
   * Find a specific GodownStock by ID
   */
  async findById(id: string | Types.ObjectId, session?: ClientSession) {
    const stockObjectId = typeof id === "string" ? generateObjectId(id) : id;
    const query = GodownStockModel.findOne({ _id: stockObjectId, isDeleted: false })
      .populate("godownId", "godownId name type country zone state district pincode isActive godownManagerId supervisorId assistantId billingUserId")
      .populate("companyGodownId", "godownId name type country zone state district pincode isActive godownManagerId supervisorId assistantId billingUserId")
      .populate("itemId", "name itemCode defaultUomId defaultPerId standardRate")
      .populate("uomId", "name symbol")
      .populate("perId", "name symbol multiplier")
      .populate("purchaseId", "items")
      .populate("stockTransferId", "sourceItems destinationItems");
    if (session) {
      query.session(session);
    }
    const doc: any = await query.lean();
    if (doc) {
      if (doc.currentStock !== undefined) doc.currentStock = roundQuantity(doc.currentStock);
      if (doc.initialStock !== undefined) doc.initialStock = roundQuantity(doc.initialStock);
      if (doc.uomQuantity !== undefined) doc.uomQuantity = roundQuantity(doc.uomQuantity);
      if (doc.rate !== undefined) doc.rate = roundAmount(doc.rate);
    }
    return doc;
  }

  /**
   * Find all GodownStock docs created by a purchase
   */
  async findByPurchaseId(purchaseId: string | Types.ObjectId) {
    const pObjectId = typeof purchaseId === "string" ? generateObjectId(purchaseId) : purchaseId;
    return await GodownStockModel.find({ purchaseId: pObjectId, isDeleted: false }).lean();
  }

  /**
   * Updates companyGodownId on all stock docs for a purchase
   */
  async updateCompanyGodownForPurchase(
    purchaseId: string | Types.ObjectId,
    companyGodownId: string | Types.ObjectId,
    updatedBy?: string | Types.ObjectId,
    session?: ClientSession
  ) {
    const pObjectId = typeof purchaseId === "string" ? generateObjectId(purchaseId) : purchaseId;
    const cgObjectId = typeof companyGodownId === "string" ? generateObjectId(companyGodownId) : companyGodownId;
    const adminObjectId = updatedBy ? (typeof updatedBy === "string" ? generateObjectId(updatedBy) : updatedBy) : undefined;

    return await GodownStockModel.updateMany(
      { purchaseId: pObjectId },
      {
        $set: {
          companyGodownId: cgObjectId,
          ...(adminObjectId ? { updatedBy: adminObjectId as any } : {}),
        },
      },
      { session }
    );
  }

  /**
   * Find all GodownStock docs created by a stock transfer
   */
  async findByStockTransferId(stockTransferId: string | Types.ObjectId) {
    const stObjectId = typeof stockTransferId === "string" ? generateObjectId(stockTransferId) : stockTransferId;
    return await GodownStockModel.find({ stockTransferId: stObjectId, isDeleted: false }).lean();
  }

  /**
   * Find all GodownStock docs created by a credit note
   */
  async findByCreditNoteId(creditNoteId: string | Types.ObjectId) {
    const cnObjectId = typeof creditNoteId === "string" ? generateObjectId(creditNoteId) : creditNoteId;
    return await GodownStockModel.find({ creditNoteId: cnObjectId, isDeleted: false }).lean();
  }

  /**
   * Delete or soft-delete all stock records for a purchase
   */
  async deleteByPurchaseId(
    purchaseId: string | Types.ObjectId,
    adminId?: string | Types.ObjectId,
    session?: ClientSession
  ) {
    const pObjectId = typeof purchaseId === "string" ? generateObjectId(purchaseId) : purchaseId;
    const adminObjectId = adminId ? (typeof adminId === "string" ? generateObjectId(adminId) : adminId) : undefined;

    return await GodownStockModel.updateMany(
      { purchaseId: pObjectId },
      {
        $set: {
          currentStock: 0,
          isActive: false,
          isDeleted: true,
          ...(adminObjectId ? { updatedBy: adminObjectId as any } : {}),
        },
      },
      { session }
    );
  }

  /**
   * Delete or soft-delete all stock records for a stock transfer
   */
  async deleteByStockTransferId(
    stockTransferId: string | Types.ObjectId,
    adminId?: string | Types.ObjectId,
    session?: ClientSession
  ) {
    const stObjectId = typeof stockTransferId === "string" ? generateObjectId(stockTransferId) : stockTransferId;
    const adminObjectId = adminId ? (typeof adminId === "string" ? generateObjectId(adminId) : adminId) : undefined;

    return await GodownStockModel.updateMany(
      { stockTransferId: stObjectId },
      {
        $set: {
          currentStock: 0,
          isActive: false,
          isDeleted: true,
          ...(adminObjectId ? { updatedBy: adminObjectId as any } : {}),
        },
      },
      { session }
    );
  }

  /**
   * Delete or soft-delete all stock records for a credit note
   */
  async deleteByCreditNoteId(
    creditNoteId: string | Types.ObjectId,
    adminId?: string | Types.ObjectId,
    session?: ClientSession
  ) {
    const cnObjectId = typeof creditNoteId === "string" ? generateObjectId(creditNoteId) : creditNoteId;
    const adminObjectId = adminId ? (typeof adminId === "string" ? generateObjectId(adminId) : adminId) : undefined;

    return await GodownStockModel.updateMany(
      { creditNoteId: cnObjectId },
      {
        $set: {
          currentStock: 0,
          isActive: false,
          isDeleted: true,
          ...(adminObjectId ? { updatedBy: adminObjectId as any } : {}),
        },
      },
      { session }
    );
  }

  /**
   * Delete or soft-delete a specific stock record by ID
   */
  async deleteById(
    id: string | Types.ObjectId,
    adminId?: string | Types.ObjectId,
    session?: ClientSession
  ) {
    const stockObjectId = typeof id === "string" ? generateObjectId(id) : id;
    const adminObjectId = adminId ? (typeof adminId === "string" ? generateObjectId(adminId) : adminId) : undefined;

    return await GodownStockModel.findByIdAndUpdate(
      stockObjectId,
      {
        $set: {
          currentStock: 0,
          isActive: false,
          isDeleted: true,
          ...(adminObjectId ? { updatedBy: adminObjectId as any } : {}),
        },
      },
      { new: true, session }
    );
  }

  /**
   * Get all available stocks (where currentStock > 0 or in includeStockIds) in accessible godowns
   */
  async getAvailableStocks(godownIds: string[], itemId?: string, search?: string, companyGodownIds?: string[], includeStockIds?: string[]) {
    if (!godownIds || godownIds.length === 0) return [];

    const godownObjectIds = godownIds.map((id) => generateObjectId(id));
    const allGodownIdVariants = [...godownObjectIds, ...godownIds];

    const stockObjectIds = (includeStockIds || []).map((id) => generateObjectId(id));
    const allStockVariants = [...stockObjectIds, ...(includeStockIds || [])];

    const matchQuery: any = {
      godownId: { $in: allGodownIdVariants },
      isDeleted: false,
    };

    if (allStockVariants.length > 0) {
      matchQuery.$or = [
        { currentStock: { $gt: 0 } },
        { _id: { $in: allStockVariants } },
      ];
    } else {
      matchQuery.currentStock = { $gt: 0 };
    }

    if (companyGodownIds && companyGodownIds.length > 0) {
      const compObjectIds = companyGodownIds.map((id) => generateObjectId(id));
      const allCompVariants = [...compObjectIds, ...companyGodownIds];
      matchQuery.companyGodownId = { $in: allCompVariants };
    }

    if (itemId && itemId.trim().length > 0) {
      matchQuery.itemId = generateObjectId(itemId.trim());
    }

    if (search && search.trim().length > 0) {
      const regex = new RegExp(search.trim(), "i");
      const searchOr = [{ dcNo: regex }, { lotNo: regex }, { batchNo: regex }];
      if (matchQuery.$or) {
        matchQuery.$and = [{ $or: matchQuery.$or }, { $or: searchOr }];
        delete matchQuery.$or;
      } else {
        matchQuery.$or = searchOr;
      }
    }

    const results = await GodownStockModel.find(matchQuery)
      .populate("godownId", "godownId name type country zone state district pincode isActive godownManagerId supervisorId assistantId billingUserId")
      .populate("companyGodownId", "godownId name type country zone state district pincode isActive godownManagerId supervisorId assistantId billingUserId")
      .populate("itemId", "name itemCode itemGroupId defaultUomId defaultPerId")
      .populate("uomId", "name symbol")
      .populate("perId", "name symbol multiplier")
      .populate("purchaseId", "items")
      .populate("stockTransferId", "sourceItems destinationItems")
      .sort({ updatedAt: -1 })
      .lean();

    return results.map((s: any) => ({
      ...s,
      currentStock: roundQuantity(s.currentStock),
      initialStock: roundQuantity(s.initialStock),
      uomQuantity: roundQuantity(s.uomQuantity),
      rate: roundRate(s.rate),
    }));
  }

  /**
   * Legacy adjustment helper for backward compatibility
   */
  async adjustStock(
    godownId: string | Types.ObjectId,
    itemId: string | Types.ObjectId,
    quantityDelta: number,
    adminId?: string | Types.ObjectId,
    session?: ClientSession
  ): Promise<any> {
    const godownObjectId = typeof godownId === "string" ? generateObjectId(godownId) : godownId;
    const itemObjectId = typeof itemId === "string" ? generateObjectId(itemId) : itemId;
    const adminObjectId = adminId ? (typeof adminId === "string" ? generateObjectId(adminId) : adminId) : undefined;
    const roundedDelta = roundQuantity(quantityDelta);

    try {
      const existing = await GodownStockModel.findOne({
        godownId: godownObjectId,
        itemId: itemObjectId,
        isDeleted: false,
      }).sort({ updatedAt: -1 });

      if (existing) {
        existing.currentStock = roundQuantity(existing.currentStock + roundedDelta);
        if (adminObjectId) existing.updatedBy = adminObjectId as any;
        await existing.save({ session });
        return existing.toObject();
      }

      const created = await GodownStockModel.create(
        [
          {
            godownId: godownObjectId,
            itemId: itemObjectId,
            currentStock: roundedDelta,
            initialStock: roundedDelta,
            batchNo: "",
            sourceType: StockSourceType.MANUAL,
            ...(adminObjectId ? { updatedBy: adminObjectId as any, createdBy: adminObjectId as any } : {}),
          },
        ],
        { session }
      );
      return created[0].toObject();
    } catch (error) {
      throw new Error(
        `[GODOWN STOCK REPOSITORY]: Failed to adjust godown stock for godown ${godownId} and item ${itemId}: ${error}`
      );
    }
  }

  /**
   * Get current stock of a specific item in a specific godown
   */
  async getStock(
    godownId: string | Types.ObjectId,
    itemId: string | Types.ObjectId
  ): Promise<number> {
    const godownObjectId = typeof godownId === "string" ? generateObjectId(godownId) : godownId;
    const itemObjectId = typeof itemId === "string" ? generateObjectId(itemId) : itemId;

    const stocks = await GodownStockModel.find({
      godownId: godownObjectId,
      itemId: itemObjectId,
      isDeleted: false,
    }).lean();

    return roundQuantity(stocks.reduce((acc, s) => acc + (s.currentStock || 0), 0));
  }

  /**
   * Get all item stocks in a specific godown
   */
  async getStocksByGodown(godownId: string | Types.ObjectId) {
    const godownObjectId = typeof godownId === "string" ? generateObjectId(godownId) : godownId;

    const stocks = await GodownStockModel.find({ godownId: godownObjectId, isDeleted: false })
      .populate("godownId", "godownId name type country zone state district pincode isActive godownManagerId supervisorId assistantId billingUserId")
      .populate("companyGodownId", "godownId name type country zone state district pincode isActive godownManagerId supervisorId assistantId billingUserId")
      .populate("itemId", "name itemCode defaultUomId defaultPerId")
      .populate("uomId", "name symbol")
      .populate("perId", "name symbol multiplier")
      .lean();

    return stocks.map((s: any) => ({
      ...s,
      currentStock: roundQuantity(s.currentStock),
      initialStock: roundQuantity(s.initialStock),
      uomQuantity: roundQuantity(s.uomQuantity),
      rate: roundRate(s.rate),
    }));
  }
}

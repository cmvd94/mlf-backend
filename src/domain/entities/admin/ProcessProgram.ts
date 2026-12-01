import {
  getModelForClass,
  index,
  modelOptions,
  prop,
  Ref,
} from "@typegoose/typegoose";
import { Environment } from "@/shared/constants/environment";
import { Admin } from "./Admin";
import { Item } from "./Item";
import { UnitOfMeasurement } from "./UnitOfMeasurement";
import { PerUnit } from "./PerUnit";
import { StockTransfer } from "./StockTransfer";
import { Types } from "mongoose";
import { roundAmount, roundQuantity } from "@/shared/utils/formatUtils";

export enum ProcessProgramType {
  DELIVERY_CHALLAN = "DELIVERY_CHALLAN",
  KNITTING_PROGRAM = "KNITTING_PROGRAM",
  KNITTING_CHARGE = "KNITTING_PROGRAM", // alias for backward compatibility
  DYEING_PROGRAM = "DYEING_PROGRAM",
}

export class ProcessProgramPartyInfo {
  @prop({ ref: () => "Godown", required: false })
  public godownId?: Ref<any>;

  @prop({ ref: () => "Party", required: false })
  public partyId?: Ref<any>;

  @prop({ type: String, required: false, trim: true, default: "" })
  public name?: string;

  @prop({ type: String, trim: true, default: "" })
  public address?: string;

  @prop({ type: String, trim: true, default: "TAMILNADU" })
  public state?: string;

  @prop({ type: String, trim: true, default: "" })
  public gstin?: string;

  @prop({ type: String, trim: true, default: "" })
  public phone?: string;
}

export class KnittingSettingLine {
  @prop({ auto: true })
  public _id!: Types.ObjectId;

  @prop({ type: String, trim: true, default: "" })
  public description!: string;

  @prop({ type: String, trim: true, default: "" })
  public dia?: string;

  @prop({ type: String, trim: true, default: "" })
  public gauge?: string;

  @prop({ type: String, trim: true, default: "" })
  public loopLength?: string;

  @prop({ type: String, trim: true, default: "" })
  public value?: string;

  @prop({ type: String, trim: true, default: "" })
  public remarks?: string;
}

export class KnittingDetails {
  @prop({ ref: () => "Godown", required: false })
  public godownId?: Ref<any>;

  @prop({ ref: () => "Party", required: false })
  public partyId?: Ref<any>;

  @prop({ type: String, trim: true, default: "" })
  public knitterName!: string;

  @prop({ type: String, trim: true, default: "" })
  public address?: string;

  @prop({ type: String, trim: true, default: "" })
  public phone?: string;

  @prop({ type: String, trim: true, default: "" })
  public gstin?: string;

  @prop({ type: String, trim: true, default: "" })
  public orderNo?: string;

  @prop({ type: String, trim: true, default: "" })
  public fabricType?: string;

  @prop({ type: String, trim: true, default: "" })
  public color?: string;
}

export type ProcessProgramDetails = KnittingDetails;
export type JobworkProgramDetails = KnittingDetails;

export class ProcessProgramItem {
  @prop({ auto: true })
  public _id!: Types.ObjectId;

  @prop({ ref: () => Item, required: false })
  public itemId?: Ref<Item>;

  @prop({ type: String, required: true, trim: true })
  public itemName!: string;

  @prop({ type: String, trim: true, default: "" })
  public hsnCode?: string;

  @prop({ ref: () => UnitOfMeasurement, required: false })
  public uomId?: Ref<UnitOfMeasurement>;

  @prop({ type: String, trim: true, default: "" })
  public uomSymbol?: string;

  @prop({
    required: false,
    default: 0,
    set: (v: number) => (v !== undefined && v !== null ? roundQuantity(v) : v),
  })
  public uomQuantity?: number;

  @prop({
    required: true,
    min: 0,
    set: (v: number) => (v !== undefined && v !== null ? roundQuantity(v) : v),
  })
  public quantity!: number;

  @prop({
    required: false,
    default: 0,
    set: (v: number) => (v !== undefined && v !== null ? roundAmount(v) : v),
  })
  public rate?: number;

  @prop({ ref: () => PerUnit, required: false })
  public perId?: Ref<PerUnit>;

  @prop({ type: String, trim: true, default: "" })
  public perSymbol?: string;

  @prop({
    required: false,
    default: 0,
    set: (v: number) => (v !== undefined && v !== null ? roundAmount(v) : v),
  })
  public amount?: number;
}

@modelOptions({
  schemaOptions: {
    timestamps: true,
    autoIndex: process.env.NODE_ENV !== Environment.PRODUCTION,
  },
})
@index(
  { programNumber: 1, financialYear: 1 },
  { unique: true, partialFilterExpression: { isDeleted: false } }
)
@index({ financialYear: 1 })
@index({ type: 1 })
@index({ date: -1 })
@index({ isGst: 1 })
@index({ "consignor.godownId": 1 })
@index({ "consignee.godownId": 1 })
@index({ "knittingDetails.godownId": 1 })
@index({ stockTransferId: 1 })
@index({ companyGodownId: 1 })
export class ProcessProgram {
  @prop({ auto: true })
  public _id!: Types.ObjectId;

  @prop({ ref: () => "Godown", required: false })
  public companyGodownId?: Ref<any>;

  @prop({
    type: String,
    enum: ProcessProgramType,
    required: true,
    default: ProcessProgramType.DELIVERY_CHALLAN,
  })
  public type!: ProcessProgramType;

  @prop({ required: true, trim: true })
  public programNumber!: string;

  @prop({ required: false, trim: true })
  public dcNumber?: string;

  @prop({ required: true })
  public date!: Date;

  @prop({ type: String, required: false, trim: true })
  public financialYear?: string;

  @prop({ default: false })
  public isGst!: boolean;

  @prop({ ref: () => StockTransfer, required: false })
  public stockTransferId?: Ref<StockTransfer>;

  @prop({ type: () => ProcessProgramPartyInfo, required: false })
  public consignor?: ProcessProgramPartyInfo;

  @prop({ type: () => ProcessProgramPartyInfo, required: false })
  public consignee?: ProcessProgramPartyInfo;

  @prop({ type: () => KnittingDetails, required: false })
  public knittingDetails?: KnittingDetails;

  @prop({ type: () => [KnittingSettingLine], required: false, default: [] })
  public knittingSettings?: KnittingSettingLine[];

  @prop({ type: () => [ProcessProgramItem], required: true, default: [] })
  public items!: ProcessProgramItem[];

  @prop({ required: true, default: 0 })
  public totalQuantity!: number;

  @prop({ required: false, default: 0 })
  public totalUomQuantity?: number;

  @prop({ type: String, trim: true, default: "" })
  public vehicleNo?: string;

  @prop({ type: String, trim: true, default: "" })
  public narration?: string;

  @prop({ default: true })
  public isActive!: boolean;

  @prop({ default: false })
  public isDeleted!: boolean;

  @prop({ required: false })
  public deletedAt?: Date;

  @prop({ ref: () => "Admin", required: false })
  public deletedBy?: Ref<Admin>;

  @prop({ ref: () => "Admin", required: true })
  public createdBy!: Ref<Admin>;

  @prop({ ref: () => "Admin", required: false })
  public updatedBy?: Ref<Admin>;

  public createdAt!: Date;
  public updatedAt!: Date;
}

export const ProcessProgramModel = getModelForClass(ProcessProgram);

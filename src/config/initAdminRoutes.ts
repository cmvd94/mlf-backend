import { adminRegisterRoute } from "@/infrastructure/bootstrapper/adminRegisterRoutes";
import { Application } from "express";
import {
  crudAdminController,
  adminAuthController,
  adminStaticDataController,
  godownController,
  accountInventoryController,
  purchaseController,
  stockSummaryController,
  stockTransferController,
  deliveryChallanController,
  processProgramController,
  saleController,
  debitNoteController,
  creditNoteController,
  proformaInvoiceController,
  purchaseOrderController,
} from "./di/initResolveDependencies";

export const initAdminRoutes = (app: Application) => {
  adminRegisterRoute(app, [
    adminAuthController,
    crudAdminController,
    adminStaticDataController,
    godownController,
    accountInventoryController,
    purchaseController,
    stockSummaryController,
    stockTransferController,
    deliveryChallanController,
    processProgramController,
    saleController,
    debitNoteController,
    creditNoteController,
    proformaInvoiceController,
    purchaseOrderController,
  ]);
};

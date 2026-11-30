import { injectable } from "tsyringe";
import { ProcessProgramRepository } from "./ProcessProgramRepository";

@injectable()
export class DeliveryChallanRepository extends ProcessProgramRepository {}

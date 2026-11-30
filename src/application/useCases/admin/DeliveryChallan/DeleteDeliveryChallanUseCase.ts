import { injectable } from "tsyringe";
import { DeleteProcessProgramUseCase } from "@/application/useCases/admin/ProcessProgram/DeleteProcessProgramUseCase";

@injectable()
export class DeleteDeliveryChallanUseCase extends DeleteProcessProgramUseCase {}

import { injectable } from "tsyringe";
import { GetProcessProgramListUseCase } from "@/application/useCases/admin/ProcessProgram/GetProcessProgramListUseCase";

@injectable()
export class GetDeliveryChallanListUseCase extends GetProcessProgramListUseCase {}

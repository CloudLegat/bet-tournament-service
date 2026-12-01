export class ResettleParkedCaseCommand {
  public constructor(public readonly caseKey: string, public readonly by: string, public readonly note: string) {}
}

export class DiscardParkedCaseCommand {
  public constructor(public readonly caseKey: string, public readonly note: string) {}
}

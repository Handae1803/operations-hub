export class DataLimitExceeded extends Error {
  constructor(message: string) {
    super(message);
    this.name = "DataLimitExceeded";
  }
}

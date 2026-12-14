export abstract class LocationProjection {
  readonly #projected: boolean;

  protected constructor(projected: boolean) {
    this.#projected = projected;
  }

  static has(location: object): boolean {
    return #projected in location && location.#projected;
  }
}

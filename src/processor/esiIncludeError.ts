export class EsiIncludeError extends Error {
    constructor(message: string) {
        super(message);
        this.name = 'EsiIncludeError';
        Object.setPrototypeOf(this, EsiIncludeError.prototype);
    }
}

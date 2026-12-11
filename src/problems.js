// -----------------------------------------------------------------------------
// Repeated failures write one line when they start (or change) and one when
// they end, never one per attempt: the debug level keeps the rest.
// -----------------------------------------------------------------------------

export class ProblemLog {
  /** @param {object} log a logger with debug/info/warn/error */
  constructor(log) {
    this.log = log;
    /** @type {Map<string, { message: string }>} active problems, by key */
    this.active = new Map();
  }

  /** A failure: logged at `level` the first time (or when the message changes), debug after. */
  fail(key, message, level = 'warn') {
    if (this.active.get(key)?.message === message) {
      this.log.debug(`${message} (again)`);
      return false;
    }
    this.active.set(key, { message });
    this.log[level](message);
    return true;
  }

  /** The problem is over: `message` at the info level, when one was logged. */
  recover(key, message) {
    if (!this.active.has(key)) {
      return false;
    }
    this.active.delete(key);
    this.log.info(message);
    return true;
  }
}

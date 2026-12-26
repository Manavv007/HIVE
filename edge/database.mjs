// Adapt Durable Object SQLite cursors to the operations used by Queue and Publisher.
export class DatabaseSync {
  constructor(storage) {
    this.storage = storage
  }
  exec(sql) {
    for (const statement of sql
      .split(';')
      .map((x) => x.trim())
      .filter(Boolean)) {
      if (statement !== 'PRAGMA journal_mode=WAL') this.storage.sql.exec(statement)
    }
  }
  prepare(sql) {
    const run = (...args) => this.storage.sql.exec(sql, ...args)
    return {
      all: (...args) => run(...args).toArray(),
      get: (...args) => run(...args).next().value,
      run: (...args) => ({ changes: run(...args).rowsWritten }),
    }
  }
  transactionSync(f) {
    return this.storage.transactionSync(f)
  }
  close() {}
}

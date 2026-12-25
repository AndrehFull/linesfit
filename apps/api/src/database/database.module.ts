import { Global, Inject, Injectable, Module, type OnApplicationShutdown } from '@nestjs/common';
import { createDatabase, type Database } from '@linesfit/database';
import { AppConfig } from '../config/app-config.js';

/** Token de injeção do cliente drizzle. Use `@InjectDb() private readonly db: Database`. */
export const DB = Symbol('DB');
const DB_CONNECTION = Symbol('DB_CONNECTION');
type Connection = ReturnType<typeof createDatabase>;

export const InjectDb = () => Inject(DB);

@Injectable()
class DatabaseLifecycle implements OnApplicationShutdown {
  constructor(@Inject(DB_CONNECTION) private readonly connection: Connection) {}

  async onApplicationShutdown(): Promise<void> {
    await this.connection.client.end({ timeout: 5 });
  }
}

@Global()
@Module({
  providers: [
    {
      provide: DB_CONNECTION,
      inject: [AppConfig],
      useFactory: (config: AppConfig) => createDatabase(config.databaseUrl),
    },
    { provide: DB, inject: [DB_CONNECTION], useFactory: (conn: Connection) => conn.db },
    DatabaseLifecycle,
  ],
  exports: [DB],
})
export class DatabaseModule {}

export type { Database };

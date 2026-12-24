import sql from 'mssql';
import type { DataSourceMode } from '@/types/kpi';

let poolPromise: Promise<sql.ConnectionPool> | null = null;

export function getConfiguredDataSource(): DataSourceMode {
  return process.env.DATA_SOURCE?.toLowerCase() === 'sqlserver' ? 'sqlserver' : 'mock';
}

export function isSqlServerConfigured(): boolean {
  return Boolean(
    process.env.DB_SERVER &&
      process.env.DB_NAME &&
      process.env.DB_USER &&
      process.env.DB_PASSWORD
  );
}

/**
 * Parses standard SSMS server strings including:
 *   - "SQLHOST"
 *   - "SQLHOST,1433"
 *   - "SQLHOST\\SQLEXPRESS"
 */
function parseSqlServerHost(
  rawServer: string,
  rawPort: string | undefined,
  rawInstance: string | undefined
): { server: string; port?: number; instanceName?: string } {
  let server = rawServer.trim();
  let port: number | undefined = rawPort ? Number(rawPort) : 1433;
  let instanceName = rawInstance?.trim() || undefined;

  if (server.includes(',')) {
    const [host, portPart] = server.split(',');
    server = host.trim();
    const parsedPort = Number(portPart?.trim());
    if (Number.isFinite(parsedPort) && parsedPort > 0) {
      port = parsedPort;
    }
    instanceName = undefined;
  } else if (server.includes('\\')) {
    const [host, inst] = server.split('\\');
    server = host.trim();
    instanceName = inst?.trim() || instanceName;
    port = undefined;
  }

  return {
    server,
    port: instanceName
      ? undefined
      : port !== undefined && Number.isFinite(port) && port > 0
      ? port
      : 1433,
    instanceName,
  };
}

function buildSqlConfig(): sql.config {
  const { server, port, instanceName } = parseSqlServerHost(
    process.env.DB_SERVER || 'localhost',
    process.env.DB_PORT,
    process.env.DB_INSTANCE_NAME
  );

  return {
    server,
    database: process.env.DB_NAME || '',
    user: process.env.DB_USER || '',
    password: process.env.DB_PASSWORD || '',
    port,
    options: {
      encrypt: process.env.DB_ENCRYPT !== 'false',
      trustServerCertificate: process.env.DB_TRUST_SERVER_CERTIFICATE !== 'false',
      instanceName,
    },
    pool: {
      max: 10,
      min: 0,
      idleTimeoutMillis: 30000,
    },
    connectionTimeout: 10000,
    requestTimeout: 20000,
  };
}

export async function getSqlPool(): Promise<sql.ConnectionPool> {
  if (!isSqlServerConfigured()) {
    throw new Error(
      'SQL Server credentials are missing. Configure DB_SERVER, DB_NAME, DB_USER, and DB_PASSWORD in .env.local.'
    );
  }

  if (!poolPromise) {
    const config = buildSqlConfig();
    poolPromise = new sql.ConnectionPool(config)
      .connect()
      .catch((error) => {
        poolPromise = null;
        throw error;
      });
  }

  return poolPromise;
}

export { sql };

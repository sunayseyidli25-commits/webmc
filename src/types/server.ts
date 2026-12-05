// Shared types for server configuration, client file status, and game modes

export interface ClientFilesStatus {
  indexHtml: boolean;
  classesJs: boolean;
  assetsEpk: boolean;
  workers: boolean;
  indexSizeBytes?: number;
}

export interface PublicServerConfig {
  wsUrl: string;
  serverName: string;
  motd: string;
  activePlayers: number;
  clientReady: boolean;
  clientProvisioning?: boolean;
  clientError?: string | null;
  clientFiles: ClientFilesStatus;
  showAdminEntry?: boolean;
}

export interface AdminServerInfo extends PublicServerConfig {
  updatedAt: string;
  envManaged: boolean;
}

export interface GameModeItem {
  id: string;
  title: string;
  subtitle: string;
  description: string;
  meta: string[];
  image: string;
  featured?: boolean;
}

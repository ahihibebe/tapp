export type PlatformType = 'mobile' | 'tv' | 'both';

export type MainTab = 'home' | 'mobile' | 'tv' | 'contact' | 'upload';

export interface AppItem {
  id: string;
  name: string;
  version: string;
  tag: 'Miễn phí' | 'MOD' | 'Open Source';
  category: string;
  platform: PlatformType;
  iconText: string;
  iconColor: string;
  iconUrl?: string;
  downloadUrl: string;
  githubRepo?: string;
  fileSize?: string;
  description?: string;
  downloads: number;
  isCustom?: boolean;
  featured?: boolean;
  createdAt: string;
}

export interface GitHubReleaseAsset {
  name: string;
  size: number;
  downloadUrl: string;
  contentType: string;
}

export interface GitHubReleaseInfo {
  repo: string;
  tagName: string;
  name: string;
  publishedAt: string;
  body: string;
  assets: GitHubReleaseAsset[];
}

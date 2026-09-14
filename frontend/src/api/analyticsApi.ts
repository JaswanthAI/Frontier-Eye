/**
 * Analytics API — fetches real aggregated data from the backend.
 */
import { api } from './apiClient';

export interface WeeklyTrend {
  day: string;
  date: string;
  people: number;
  vehicles: number;
  threats: number;
  crossings: number;
}

export interface CategoryCount {
  name: string;
  count: number;
  fill: string;
}

export interface SectorCount {
  sector: string;
  full_sector: string;
  detections: number;
}

export interface SeveritySlice {
  name: string;
  value: number;
  color: string;
}

export interface AnalyticsKPIs {
  total_cameras: number;
  online_cameras: number;
  active_issues: number;
  uptime_pct: number;
  total_alerts: number;
  active_alerts: number;
  total_detections: number;
}

export interface AnalyticsSummary {
  generated_at: string;
  weekly_trends: WeeklyTrend[];
  threats_by_category: CategoryCount[];
  sector_distribution: SectorCount[];
  severity_pie: SeveritySlice[];
  kpis: AnalyticsKPIs;
}

export const analyticsApi = {
  getSummary: () => api.get<AnalyticsSummary>('/analytics/summary'),
};

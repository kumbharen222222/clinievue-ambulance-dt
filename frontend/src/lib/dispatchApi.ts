import { API_BASE_URL } from './api';
import { getAuthHeaders } from './auth';
import type { TrafficLevel } from './ambulanceTwin';

export type DispatchStatus =
  | 'pending'
  | 'dispatched'
  | 'en_route'
  | 'approaching'
  | 'arrived'
  | 'cancelled'
  | 'rejected_fraud';

export interface DispatchRecord {
  id: string;
  customer_id: string;
  customer_name: string;
  customer_email: string;
  hospital_id: string;
  hospital_name: string;
  hospital_city: string;
  distance_km: number;
  nabh: boolean;
  price_tier?: string | null;
  specialty?: string | null;
  pickup_label: string;
  emergency_type: string;
  patient_name: string;
  patient_phone: string;
  notes: string;
  status: DispatchStatus;
  permission_granted: boolean;
  unit_id: string;
  unit_call_sign: string;
  is_running: boolean;
  siren_active: boolean;
  green_corridor: boolean;
  traffic: TrafficLevel;
  ed_status: string;
  progress: number;
  speed_kmh: number;
  distance_remaining_km: number;
  eta_minutes: number;
  fraud_flagged: boolean;
  fraud_reason?: string | null;
  dismissed_by_customer: boolean;
  created_at: string;
  updated_at: string;
  last_tick_at: string;
}

export interface CreateDispatchPayload {
  hospital_id: string;
  hospital_name: string;
  hospital_city: string;
  distance_km: number;
  nabh: boolean;
  price_tier?: string;
  specialty?: string;
  pickup_label: string;
  emergency_type: string;
  patient_name?: string;
  patient_phone?: string;
  notes?: string;
}

export interface HospitalControlPayload {
  action?: 'approve_dispatch' | 'pause' | 'resume' | 'reset' | 'mark_arrived';
  unit_id?: string;
  unit_call_sign?: string;
  siren_active?: boolean;
  green_corridor?: boolean;
  traffic?: TrafficLevel;
  ed_status?: string;
}

const DISPATCH_BASE = `${API_BASE_URL}/api/v1/dispatch`;

export async function requestAmbulanceDispatch(payload: CreateDispatchPayload): Promise<DispatchRecord> {
  const res = await fetch(`${DISPATCH_BASE}/request`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...getAuthHeaders() },
    body: JSON.stringify(payload),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.detail || 'Failed to request emergency dispatch');
  return data as DispatchRecord;
}

export async function fetchMyActiveDispatch(): Promise<DispatchRecord | null> {
  const res = await fetch(`${DISPATCH_BASE}/my-active`, {
    headers: { ...getAuthHeaders() },
  });
  if (!res.ok) return null;
  return (await res.json()) as DispatchRecord | null;
}

export async function fetchHospitalQueue(includeRemoved = true): Promise<DispatchRecord[]> {
  const res = await fetch(`${DISPATCH_BASE}/hospital-queue?include_removed=${includeRemoved}`, {
    headers: { ...getAuthHeaders() },
  });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw new Error(data.detail || 'Failed to load hospital dispatch queue');
  }
  return (await res.json()) as DispatchRecord[];
}

export async function controlDispatch(
  dispatchId: string,
  payload: HospitalControlPayload
): Promise<DispatchRecord> {
  const res = await fetch(`${DISPATCH_BASE}/${dispatchId}/control`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json', ...getAuthHeaders() },
    body: JSON.stringify(payload),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.detail || 'Failed to update dispatch controls');
  return data as DispatchRecord;
}

export async function flagFraudDispatch(dispatchId: string, reason?: string): Promise<DispatchRecord> {
  const res = await fetch(`${DISPATCH_BASE}/${dispatchId}/fraud`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...getAuthHeaders() },
    body: JSON.stringify({ reason }),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.detail || 'Failed to remove fraud request');
  return data as DispatchRecord;
}

export async function deleteDispatchPermanently(dispatchId: string): Promise<void> {
  const res = await fetch(`${DISPATCH_BASE}/${dispatchId}`, {
    method: 'DELETE',
    headers: { ...getAuthHeaders() },
  });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw new Error(data.detail || 'Failed to delete dispatch record');
  }
}

export async function cancelDispatch(dispatchId: string): Promise<DispatchRecord> {
  const res = await fetch(`${DISPATCH_BASE}/${dispatchId}/cancel`, {
    method: 'POST',
    headers: { ...getAuthHeaders() },
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.detail || 'Failed to cancel dispatch');
  return data as DispatchRecord;
}

export async function dismissDispatch(dispatchId: string): Promise<void> {
  const res = await fetch(`${DISPATCH_BASE}/${dispatchId}/dismiss`, {
    method: 'POST',
    headers: { ...getAuthHeaders() },
  });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw new Error(data.detail || 'Failed to dismiss dispatch');
  }
}

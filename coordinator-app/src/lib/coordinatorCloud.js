import { supabase, workspaceId } from './supabase.js';

export async function loadWorkspace(userId) {
  const { data, error } = await supabase
    .from('coordinator_workspaces')
    .select('id, data, updated_at')
    .eq('id', workspaceId)
    .eq('owner_id', userId)
    .single();
  if (error) throw error;
  return data;
}
export async function saveWorkspace(userId, data) {
  const { data: saved, error } = await supabase
    .from('coordinator_workspaces')
    .update({ data, updated_at: new Date().toISOString() })
    .eq('id', workspaceId)
    .eq('owner_id', userId)
    .select('id')
    .single();
  if (error) throw error;
  if (!saved) throw new Error('The signed-in secretary cannot update this workspace.');
}

export async function loadRequests() {
  const { data, error } = await supabase
    .from('program_requests')
    .select('*')
    .eq('workspace_id', workspaceId)
    .order('created_at', { ascending: false });
  if (error) throw error;
  return data || [];
}

export async function submitRequest(request) {
  const { error } = await supabase.from('program_requests').insert({
    workspace_id: workspaceId,
    title: request.title,
    program_type: request.program_type,
    ministry: request.ministry,
    requester_name: request.requester_name,
    requester_contact: request.requester_contact,
    preferred_date: request.preferred_date,
    preferred_time: request.preferred_time || null,
    duration_minutes: request.duration_minutes ? Number(request.duration_minutes) : null,
    venue: request.venue || '',
    purpose: request.purpose,
    equipment_needs: request.equipment_needs || '',
  });
  if (error) throw error;
}

export async function updateRequest(id, changes) {
  const { error } = await supabase
    .from('program_requests')
    .update(changes)
    .eq('id', id)
    .eq('workspace_id', workspaceId)
    .select('id')
    .single();
  if (error) throw error;
}

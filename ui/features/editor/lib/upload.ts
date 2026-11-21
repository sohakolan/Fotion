/** Copies a file into the vault (`attachments/…`); the error message comes from the server. */
export async function upload(file: File): Promise<{ path: string; name: string; size: number }> {
  const response = await fetch('/api/attachments', { method: 'POST', headers: { 'Content-Type': 'application/octet-stream', 'X-File-Name': encodeURIComponent(file.name) }, body: file });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || 'Import impossible.');
  return data;
}

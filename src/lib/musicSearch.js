// A pesquisa aceita o nome da música, o artista ou o link de um vídeo do YouTube.
export async function searchMusic(query, { auth, studentName, turmaId } = {}) {
  let response
  try {
    response = await fetch('/api/music-search', {
      method:'POST', headers:{ 'Content-Type':'application/json' },
      body:JSON.stringify({ query, auth, studentName, turmaId }),
    })
  } catch { throw new Error('Sem conexão agora. Tente de novo.') }
  const data = await response.json().catch(() => ({}))
  if (!response.ok) throw new Error(data.message || 'Não foi possível pesquisar agora.')
  return Array.isArray(data.tracks) ? data.tracks : []
}

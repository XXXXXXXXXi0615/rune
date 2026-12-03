export function relativeTime(date: number | string): string {
  const diff = Date.now() - new Date(date).getTime();
  const mins = Math.floor(diff / 60000);
  const hours = Math.floor(diff / 3600000);
  const days = Math.floor(diff / 86400000);

  if (mins < 1) return '剛剛';
  if (mins < 60) return `${mins}分鐘前`;
  if (hours < 24) return `${hours}小時前`;
  if (days < 7) return `${days}天前`;
  return new Date(date).toLocaleDateString('zh-TW', { month: 'numeric', day: 'numeric' });
}

import { useMemo } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useApp } from '../lib/app.tsx';
import { Grid, kinds } from '../lib/records.tsx';
import { Page, Tabs } from '../lib/ui.tsx';

export default function Records() {
  const { data } = useApp(), [q, setQ] = useSearchParams(), all = useMemo(() => kinds(data), [data]), list = ['rooms', 'subjects', 'groups', 'departments', 'designations', 'holidays', 'relations'], k = list.includes(q.get('list') ?? '') ? q.get('list')! : 'rooms';
  return <Page title={data.settings.nav.find((n: any) => n.key === 'records')?.name || 'Rooms and lists'} sub="The basic lists everything else is built from."><Tabs value={k} set={(v) => setQ({ list: v })} options={list.map((x) => [x, all[x].many, (data as any)[x].length ? undefined : 0])} /><Grid key={k} kind={all[k]} /></Page>;
}

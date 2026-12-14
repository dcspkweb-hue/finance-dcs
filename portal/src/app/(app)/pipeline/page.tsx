import { q } from '@/lib/db';
import { aed, CLOSED, STAGES, stageLabel } from '@/lib/format';
import { PageHead } from '@/components/ui';
import { Kanban } from '@/components/client';

export default async function Pipeline() {
  const cards = await q(
    `select id, name, email, company, coalesce(product_interest, investment_type) as product_interest, est_value::text, score, temperature, stage, ai_paused, compliance_flag
       from fin.leads where pipeline = 'funds' order by score desc`);
  const stages = STAGES.funds;
  const labels = Object.fromEntries(stages.map((s) => [s, stageLabel(s)]));
  const open = cards.filter((c: any) => !CLOSED.includes(c.stage));
  const total = open.reduce((a: number, c: any) => a + Number(c.est_value || 0), 0);

  return (
    <div className="page">
      <PageHead title="New investor pipeline" sub={`${open.length} open · ${aed(total)} estimated · drag cards to move stage`} />
      <Kanban stages={stages} cards={cards as any} labels={labels} />
    </div>
  );
}

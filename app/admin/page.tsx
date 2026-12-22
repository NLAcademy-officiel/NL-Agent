import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { cookies } from "next/headers";
import { DashboardTopbar } from "@/components/dashboard/topbar";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { prisma } from "@/lib/database/prisma";
import { getSession } from "@/lib/auth/session";
import { isPlatformAdminSession } from "@/lib/admin/access";
import { legacySummary } from "@/lib/admin/legacy-sales";
import { getVisitStats } from "@/lib/analytics/visits";
import { countPerDay, lastDays, sumPerDay, total, type DayPoint } from "@/lib/analytics/series";

export const metadata: Metadata = {
title: "Administration | NL Agent",
};

export const dynamic = "force-dynamic";

export default async function AdminPage() {
const cookieStore = cookies();
const token = cookieStore.get("nl_agent_session")?.value;

if (!token) {
redirect("/auth/login");
}

const session = await getSession(token);

if (!session) {
redirect("/auth/login");
}

// Seul un administrateur de la plateforme peut accéder aux données globales
// (rôle PLATFORM_ADMIN ou e-mail listé dans PLATFORM_ADMIN_EMAILS).
if (!(await isPlatformAdminSession(session))) {
redirect("/dashboard");
}

const now = new Date();
const days = lastDays(7, now);
const since = new Date(`${days[0]}T00:00:00.000Z`);
const todayKey = days[days.length - 1] ?? "";

const [
organizations,
users,
activeSubscriptions,
trials,
conversations,
prospects,
agents,
payments,
latestSubscriptions,
latestUsers,
latestOrganizations,
visitStats,
userDates,
agentDates,
paidPayments,
] = await Promise.all([
prisma.organization.count(),

prisma.user.count(),

prisma.chariowSubscription.count({
where: {
status: "ACTIVE",
},
}),

prisma.chariowSubscription.count({
where: {
status: "TRIAL",
},
}),

prisma.conversation.count(),

prisma.lead.count(),

prisma.agent.count(),

prisma.paymentProof.count(),

prisma.chariowSubscription.findMany({
orderBy: {
createdAt: "desc",
},
take: 5,
include: {
organization: {
select: {
name: true,
},
},
},
}),

prisma.user.findMany({
orderBy: {
createdAt: "desc",
},
take: 5,
select: {
id: true,
name: true,
email: true,
role: true,
createdAt: true,
organization: {
select: {
name: true,
},
},
},
}),

prisma.organization.findMany({
orderBy: {
createdAt: "desc",
},
take: 5,
select: {
id: true,
name: true,
slug: true,
createdAt: true,
},
}),

getVisitStats(now),

prisma.user.findMany({
where: { createdAt: { gte: since } },
select: { createdAt: true },
}),

prisma.agent.findMany({
where: { createdAt: { gte: since } },
select: { createdAt: true },
}),

prisma.sasPayPayment.findMany({
where: { status: "PAID" },
select: { amount: true, paidAt: true, createdAt: true },
}),
]);

const legacy = legacySummary();

const userSeries = countPerDay(userDates.map((u) => u.createdAt), days);
const agentSeries = countPerDay(agentDates.map((a) => a.createdAt), days);
const paymentItems = paidPayments.map((p) => ({ date: p.paidAt ?? p.createdAt, amount: p.amount }));
const revenueSeries = sumPerDay(paymentItems, days);
const saspayTotal = paymentItems.reduce((sum, p) => sum + p.amount, 0);
const todayOf = (series: DayPoint[]) => series.find((p) => p.day === todayKey)?.value ?? 0;

return (
<>
<DashboardTopbar title="Administration" />

<main className="p-6">
<div className="mb-8">
<div className="flex flex-wrap items-center gap-3">
<Badge variant="neutral">Administration NL Agent</Badge>

<span className="text-sm text-white/50">
Accès : {session.role}
</span>
</div>

<h1 className="mt-4 text-2xl font-semibold text-white">
Vue globale de NL Agent
</h1>

<p className="mt-2 max-w-3xl text-sm text-white/60">
Supervisez les utilisateurs, organisations, abonnements,
conversations, prospects, agents IA et paiements de toute
l&apos;application NL Agent.
</p>
</div>

{/* TRAFIC ET CROISSANCE : aujourd'hui / 7 jours / total */}

<div className="grid gap-4 lg:grid-cols-3">
<TrendCard
title="Visiteurs (clics sur le lien)"
accent="from-sky-500/20"
today={visitStats.todayVisitors}
week={visitStats.last7Visitors}
all={visitStats.totalVisitors}
series={visitStats.dailyVisitors}
note={visitStats.ok ? `${visitStats.totalVisits} visites au total` : "Suivi indisponible pour le moment"}
/>

<TrendCard
title="Nouveaux utilisateurs"
accent="from-emerald-500/20"
today={todayOf(userSeries)}
week={total(userSeries)}
all={users}
series={userSeries}
note="Comptes créés"
/>

<TrendCard
title="Équipes IA créées"
accent="from-violet-500/20"
today={todayOf(agentSeries)}
week={total(agentSeries)}
all={agents}
series={agentSeries}
note="Agents IA créés par les utilisateurs"
/>
</div>

<p className="mt-2 text-xs text-white/40">
Le comptage des visiteurs a démarré lors de la mise en ligne de cette fonction : il n&apos;y a pas d&apos;historique avant cette date. Jours en heure d&apos;Abidjan (UTC).
</p>

{/* REVENUS */}

<section className="mt-8">
<Card className="overflow-hidden">
<CardHeader>
<CardTitle>Ventes et revenus</CardTitle>
</CardHeader>

<CardContent>
<div className="grid gap-4 md:grid-cols-3">
<div className="rounded-2xl border border-white/10 bg-gradient-to-br from-amber-500/15 to-transparent p-5">
<p className="text-sm text-white/60">Ventes antérieures (saisies)</p>
<p className="mt-2 text-3xl font-bold text-white">{formatFcfa(legacy.revenue)}</p>
<p className="mt-2 text-xs text-white/50">{legacy.subscriptions} abonnements vendus avant SasPay</p>
<ul className="mt-3 space-y-1 text-sm text-white/70">
{legacy.lines.map((line) => (
<li key={line.plan} className="flex justify-between gap-3">
<span>{line.count} × {line.plan} ({formatFcfa(line.unitPrice)})</span>
<span className="font-medium text-white">{formatFcfa(line.count * line.unitPrice)}</span>
</li>
))}
</ul>
</div>

<div className="rounded-2xl border border-white/10 bg-gradient-to-br from-emerald-500/15 to-transparent p-5">
<p className="text-sm text-white/60">Paiements SasPay confirmés</p>
<p className="mt-2 text-3xl font-bold text-white">{formatFcfa(saspayTotal)}</p>
<p className="mt-2 text-xs text-white/50">{paidPayments.length} paiement(s) · 7 derniers jours : {formatFcfa(total(revenueSeries))}</p>
<p className="mt-3 text-xs text-white/40">Aujourd&apos;hui : {formatFcfa(todayOf(revenueSeries))}</p>
</div>

<div className="rounded-2xl border border-white/10 bg-gradient-to-br from-sky-500/20 to-transparent p-5">
<p className="text-sm text-white/60">Total général</p>
<p className="mt-2 text-3xl font-bold text-white">{formatFcfa(legacy.revenue + saspayTotal)}</p>
<p className="mt-2 text-xs text-white/50">{legacy.subscriptions + paidPayments.length} abonnements payés</p>
</div>
</div>

<Bars series={revenueSeries} format={formatFcfa} color="bg-emerald-400" />
</CardContent>
</Card>
</section>

<h2 className="mb-3 mt-10 text-sm font-semibold uppercase tracking-wide text-white/50">Vue d&apos;ensemble</h2>


<div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
<AdminCard
title="Organisations"
value={organizations}
description="Organisations enregistrées"
/>

<AdminCard
title="Utilisateurs"
value={users}
description="Comptes utilisateurs"
/>

<AdminCard
title="Abonnements actifs"
value={activeSubscriptions}
description="Abonnements actuellement actifs"
/>

<AdminCard
title="Essais gratuits"
value={trials}
description="Abonnements en période d'essai"
/>

<AdminCard
title="Conversations"
value={conversations}
description="Conversations enregistrées"
/>

<AdminCard
title="Prospects"
value={prospects}
description="Prospects enregistrés"
/>

<AdminCard
title="Agents IA"
value={agents}
description="Agents créés"
/>

<AdminCard
title="Paiements enregistrés"
value={payments}
description="Preuves de paiement"
/>
</div>

{/* DERNIERS ABONNEMENTS */}

<section className="mt-8">
<Card>
<CardHeader>
<CardTitle>Derniers abonnements</CardTitle>
</CardHeader>

<CardContent>
{latestSubscriptions.length === 0 ? (
<p className="text-sm text-white/50">
Aucun abonnement enregistré.
</p>
) : (
<div className="space-y-4">
{latestSubscriptions.map((subscription) => (
<div
key={subscription.id}
className="flex flex-col gap-2 rounded-xl border border-white/10 p-4 sm:flex-row sm:items-center sm:justify-between"
>
<div>
<p className="font-medium text-white">
{subscription.planName || "Plan non renseigné"}
</p>

<p className="text-sm text-white/50">
{subscription.organization.name}
</p>
</div>

<div className="flex items-center gap-3">
<Badge variant="neutral">
{subscription.status}
</Badge>

<span className="text-xs text-white/40">
{formatDate(subscription.createdAt)}
</span>
</div>
</div>
))}
</div>
)}
</CardContent>
</Card>
</section>

{/* DERNIERS UTILISATEURS */}

<section className="mt-6">
<Card>
<CardHeader>
<CardTitle>Derniers utilisateurs</CardTitle>
</CardHeader>

<CardContent>
{latestUsers.length === 0 ? (
<p className="text-sm text-white/50">
Aucun utilisateur enregistré.
</p>
) : (
<div className="space-y-4">
{latestUsers.map((user) => (
<div
key={user.id}
className="flex flex-col gap-2 rounded-xl border border-white/10 p-4 sm:flex-row sm:items-center sm:justify-between"
>
<div>
<p className="font-medium text-white">
{user.name || "Utilisateur sans nom"}
</p>

<p className="text-sm text-white/50">
{user.email}
</p>

<p className="text-xs text-white/40">
{user.organization.name}
</p>
</div>

<div className="flex items-center gap-3">
<Badge variant="neutral">
{user.role}
</Badge>

<span className="text-xs text-white/40">
{formatDate(user.createdAt)}
</span>
</div>
</div>
))}
</div>
)}
</CardContent>
</Card>
</section>

{/* DERNIÈRES ORGANISATIONS */}

<section className="mt-6">
<Card>
<CardHeader>
<CardTitle>Dernières organisations</CardTitle>
</CardHeader>

<CardContent>
{latestOrganizations.length === 0 ? (
<p className="text-sm text-white/50">
Aucune organisation enregistrée.
</p>
) : (
<div className="space-y-4">
{latestOrganizations.map((organization) => (
<div
key={organization.id}
className="flex flex-col gap-2 rounded-xl border border-white/10 p-4 sm:flex-row sm:items-center sm:justify-between"
>
<div>
<p className="font-medium text-white">
{organization.name}
</p>

<p className="text-sm text-white/50">
{organization.slug}
</p>
</div>

<span className="text-xs text-white/40">
{formatDate(organization.createdAt)}
</span>
</div>
))}
</div>
)}
</CardContent>
</Card>
</section>
</main>
</>
);
}

function AdminCard({
title,
value,
description,
}: {
title: string;
value: number;
description: string;
}) {
return (
<Card>
<CardContent className="p-5">
<p className="text-sm text-white/50">{title}</p>

<p className="mt-2 text-3xl font-bold text-white">
{value}
</p>

<p className="mt-2 text-xs text-white/40">
{description}
</p>
</CardContent>
</Card>
);
}

function formatDate(date: Date) {
return new Intl.DateTimeFormat("fr-FR", {
day: "2-digit",
month: "2-digit",
year: "numeric",
}).format(date);
}


function formatFcfa(value: number) {
return `${new Intl.NumberFormat("fr-FR").format(value).replace(/[\u202f\u00a0]/g, " ")} F`;
}

function Bars({
series,
format = (v: number) => String(v),
color = "bg-sky-400",
}: {
series: DayPoint[];
format?: (value: number) => string;
color?: string;
}) {
const max = Math.max(1, ...series.map((p) => p.value));

return (
<div className="mt-5 flex h-28 items-end gap-2">
{series.map((point) => (
<div key={point.day} className="flex h-full flex-1 flex-col justify-end text-center" title={`${point.label} : ${format(point.value)}`}>
<span className="mb-1 text-[10px] text-white/60">{point.value > 0 ? format(point.value) : ""}</span>
<div
className={`w-full rounded-t-md ${color} ${point.value === 0 ? "opacity-20" : ""}`}
style={{ height: `${Math.max(point.value === 0 ? 3 : 8, (point.value / max) * 70)}%` }}
/>
<span className="mt-1 text-[10px] text-white/40">{point.label}</span>
</div>
))}
</div>
);
}

function TrendCard({
title,
accent,
today,
week,
all,
series,
note,
}: {
title: string;
accent: string;
today: number;
week: number;
all: number;
series: DayPoint[];
note: string;
}) {
return (
<Card className="overflow-hidden">
<CardContent className={`bg-gradient-to-br ${accent} to-transparent p-5`}>
<p className="text-sm font-medium text-white/80">{title}</p>

<div className="mt-4 grid grid-cols-3 gap-2 text-center">
<Stat label="Aujourd'hui" value={today} />
<Stat label="7 jours" value={week} />
<Stat label="Total" value={all} />
</div>

<Bars series={series} />

<p className="mt-3 text-xs text-white/40">{note}</p>
</CardContent>
</Card>
);
}

function Stat({ label, value }: { label: string; value: number }) {
return (
<div className="rounded-xl bg-white/5 px-2 py-3">
<p className="text-2xl font-bold text-white">{value}</p>
<p className="text-[11px] uppercase tracking-wide text-white/50">{label}</p>
</div>
);
}

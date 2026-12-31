"""
One dashboard endpoint whose answer depends on who is asking. Sections a role may not see are simply NOT in the reply
(not hidden by the browser), so the numbers never leave the server for the wrong person.
"""
import datetime
from decimal import Decimal

from django.db.models import Count, F, Q, Sum
from django.utils import timezone

from apps.accounts.models import User
from apps.crm.models import Lead
from apps.hr.models import Attendance, Employee, LeaveRequest
from apps.inventory.models import Product
from apps.invoicing import services as invoicing
from apps.invoicing.models import Invoice, Payment
from apps.marketing.models import Campaign, Recipient
from apps.marketing import services as marketing
from apps.notifications.models import EmailLog, SmsLog

R = User.Role
EVERYTHING = {"revenue", "receivables", "inventory", "workforce", "pipeline", "campaigns", "recent_sales",
              "queue_stock", "queue_leave", "queue_invoices", "queue_failed"}
SECTIONS_BY_ROLE = {
    R.SUPER_ADMIN: EVERYTHING,
    R.MANAGEMENT: EVERYTHING,
    R.FINANCE: {"revenue", "receivables", "recent_sales", "queue_invoices"},
    R.INVENTORY: {"inventory", "queue_stock"},
    R.HR: {"workforce", "queue_leave"},
    # a Sales Rep gets the same tiles about their OWN work only (the helpers below filter by owner)
    R.SALES: {"revenue", "receivables", "pipeline", "recent_sales", "queue_invoices"},
    # Marketing follows the CRM rule: customers yes, the leads pipeline no
    R.MARKETING: {"campaigns"},
}
RANGES = {7: 1, 30: 5, 90: 15}  # chart days -> days per bar
QUEUE_PER_KIND = 3


def sections_for(user) -> set:
    return SECTIONS_BY_ROLE.get(user.role, set()) if user.is_authenticated else set()


def _money(v) -> str:
    return str(Decimal(v or 0).quantize(Decimal("0.01")))


def _own(user) -> bool:
    return user.role == R.SALES


# ------------------------------------------------------------------- sections
def revenue(user, days: int, today) -> dict:
    invoices = invoicing.visible_invoices(user).filter(status=Invoice.Status.SENT)
    month_start = today.replace(day=1)
    pays = Payment.objects.filter(invoice__status=Invoice.Status.SENT, received_at__date__gte=month_start)
    if _own(user):
        pays = pays.filter(invoice__created_by=user)
    split = {r["invoice__source"]: r["t"] for r in pays.values("invoice__source").annotate(t=Sum("amount"))}
    pos, inv = split.get(Invoice.Source.POS, 0) or 0, split.get(Invoice.Source.INVOICE, 0) or 0

    per_bar = RANGES[days]
    start = today - datetime.timedelta(days=days - 1)
    bars = []
    for i in range(0, days, per_bar):
        a, b = start + datetime.timedelta(days=i), start + datetime.timedelta(days=min(i + per_bar, days) - 1)
        bars.append({"label": f"{a:%a}" if per_bar == 1 else f"{b.day} {b:%b}", "from": a.isoformat(), "to": b.isoformat(),
                     "pos": Decimal(0), "invoiced": Decimal(0)})
    for issued, source, total in invoices.filter(issue_date__gte=start, issue_date__lte=today).values_list("issue_date", "source", "total"):
        bar = bars[(issued - start).days // per_bar]
        bar["pos" if source == Invoice.Source.POS else "invoiced"] += total
    for bar in bars:
        bar["pos"], bar["invoiced"] = _money(bar["pos"]), _money(bar["invoiced"])
    return {"month": f"{today:%B %Y}", "collected": _money(pos + inv), "collected_pos": _money(pos),
            "collected_invoices": _money(inv), "days": days, "trend": bars}


def receivables(user, today) -> dict:
    qs = invoicing.visible_invoices(user)
    open_ = invoicing.filter_by_status(qs, "open", today)
    outstanding = open_.aggregate(t=Sum(F("total") - F("paid_amount")))["t"] or 0
    return {"open_count": open_.count(), "overdue_count": invoicing.filter_by_status(qs, "overdue", today).count(),
            "outstanding": _money(outstanding)}


def inventory() -> dict:
    products = Product.objects.filter(is_active=True)
    return {"total_units": products.aggregate(t=Sum("stock"))["t"] or 0,
            "low_stock": products.filter(stock__gt=0, stock__lte=F("min_stock")).count(),
            "out_of_stock": products.filter(stock__lte=0).count()}


def workforce(today) -> dict:
    active = Employee.objects.filter(status=Employee.Status.ACTIVE)
    checked_in = Attendance.objects.filter(date=today, employee__in=active, check_in__isnull=False)
    on_leave = active.filter(pk__in=LeaveRequest.objects.filter(
        status=LeaveRequest.Status.APPROVED, start_date__lte=today, end_date__gte=today).values("employee_id")).count()
    return {"headcount": active.count(), "present_today": checked_in.count(),
            "late_today": checked_in.filter(status=Attendance.Status.LATE).count(), "on_leave_today": on_leave,
            "pending_leave": LeaveRequest.objects.filter(status=LeaveRequest.Status.PENDING).count()}


def pipeline(user) -> dict:
    from apps.crm.services import visible_leads

    leads = visible_leads(user)
    rows = {r["stage"]: r for r in leads.values("stage").annotate(n=Count("id"), v=Sum("estimated_value"))}
    stages = [{"stage": s, "count": rows.get(s, {}).get("n", 0), "value": _money(rows.get(s, {}).get("v"))}
              for s in (Lead.Stage.NEW, Lead.Stage.QUALIFIED, Lead.Stage.PROPOSAL, Lead.Stage.WON)]
    active = [s for s in stages if s["stage"] != Lead.Stage.WON]
    return {"stages": stages, "active_count": sum(s["count"] for s in active),
            "active_value": _money(sum(Decimal(s["value"]) for s in active))}


def campaigns() -> dict:
    sent = Recipient.objects.filter(status=Recipient.Status.SENT).count()
    recent = []
    for c in Campaign.objects.order_by("-created_at", "-id")[:3]:
        rows = c.recipients.values_list("status", flat=True)
        recent.append({"id": c.id, "name": c.name, "channel": c.channel, "segment": c.segment, "status": c.status,
                       "sent": sum(1 for s in rows if s == Recipient.Status.SENT), "audience": len(rows),
                       "conversions": marketing.conversions(c)})
    return {"active_count": Campaign.objects.filter(status=Campaign.Status.ACTIVE).count(), "messages_sent": sent,
            "recent": recent,
            "reach": {"email": len(marketing.audience(Campaign.Segment.ALL, Campaign.Channel.EMAIL)),
                      "sms": len(marketing.audience(Campaign.Segment.ALL, Campaign.Channel.SMS))}}


def recent_sales(user) -> list:
    qs = invoicing.pos_sales_for(user).filter(status=Invoice.Status.SENT).order_by("-created_at", "-id")[:5]
    out = []
    for inv in qs:
        pay = next(iter(inv.payments.all()), None)
        out.append({"id": inv.id, "number": inv.number, "customer": inv.customer_name,
                    "at": (pay.received_at if pay else inv.created_at).isoformat(),
                    "items": sum(i.quantity for i in inv.items.all()), "method": pay.get_method_display() if pay else "",
                    "total": _money(inv.total), "emailed": bool(inv.emailed_at)})
    return out


# ---------------------------------------------------------------------- queue
def queue(user, wanted: set, today) -> list:
    out = []
    if "queue_stock" in wanted:
        for p in Product.objects.filter(is_active=True, stock__lte=F("min_stock")).order_by("stock", "name")[:QUEUE_PER_KIND]:
            out.append({"type": "low_stock", "product": p.name, "sku": p.sku, "stock": p.stock, "unit": p.unit,
                        "min_stock": p.min_stock, "status": "Out of Stock" if p.stock <= 0 else "Low Stock"})
    if "queue_leave" in wanted:
        for lv in LeaveRequest.objects.filter(status=LeaveRequest.Status.PENDING).select_related(
                "employee__user", "leave_type").order_by("start_date")[:QUEUE_PER_KIND]:
            u = lv.employee.user
            out.append({"type": "leave", "employee": u.get_full_name() or u.email, "leave_type": lv.leave_type.name,
                        "days": f"{lv.days:g}", "start_date": lv.start_date.isoformat()})
    if "queue_invoices" in wanted:
        qs = invoicing.visible_invoices(user)
        overdue = invoicing.filter_by_status(qs, "overdue", today).order_by("due_date")
        waiting = invoicing.filter_by_status(qs, "open", today).exclude(pk__in=overdue.values("pk")).order_by("due_date")
        for inv in [*overdue[:QUEUE_PER_KIND], *waiting[:max(0, QUEUE_PER_KIND - min(overdue.count(), QUEUE_PER_KIND))]]:
            late = inv.due_date < today
            out.append({"type": "invoice", "number": inv.number, "customer": inv.customer_name,
                        "balance": _money(inv.balance), "due_date": inv.due_date.isoformat(),
                        "status": "Overdue" if late else ("Partially Paid" if inv.paid_amount > 0 else "Unpaid")})
    if "queue_failed" in wanted:
        since = timezone.now() - datetime.timedelta(days=7)
        rows = [("Email", r.kind, r.to, r.created_at) for r in EmailLog.objects.filter(status="FAILED", created_at__gte=since)[:QUEUE_PER_KIND]]
        rows += [("SMS", r.kind, r.to, r.created_at) for r in SmsLog.objects.filter(status="FAILED", created_at__gte=since)[:QUEUE_PER_KIND]]
        for channel, kind, to, at in sorted(rows, key=lambda r: r[3], reverse=True)[:QUEUE_PER_KIND]:
            out.append({"type": "failed_message", "channel": channel, "kind": kind, "to": to, "at": at.isoformat()})
    return out


def build(user, days: int = 7) -> dict:
    days = days if days in RANGES else 7
    today = timezone.localdate()
    want = sections_for(user)
    data = {"scope": "own" if _own(user) else "company", "sections": sorted(want), "date": today.isoformat()}
    if "revenue" in want:
        data["revenue"] = revenue(user, days, today)
    if "receivables" in want:
        data["receivables"] = receivables(user, today)
    if "inventory" in want:
        data["inventory"] = inventory()
    if "workforce" in want:
        data["workforce"] = workforce(today)
    if "pipeline" in want:
        data["pipeline"] = pipeline(user)
    if "campaigns" in want:
        data["campaigns"] = campaigns()
    if "recent_sales" in want:
        data["recent_sales"] = recent_sales(user)
    data["queue"] = queue(user, want, today)
    return data

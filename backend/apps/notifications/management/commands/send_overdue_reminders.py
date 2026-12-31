from django.core.management.base import BaseCommand

from apps.notifications.notify import overdue_reminders


class Command(BaseCommand):
    help = "Email customers about overdue invoices (once per --every days each) and send Finance a summary."

    def add_arguments(self, parser):
        parser.add_argument("--every", type=int, default=7, help="Days to wait before reminding about the same invoice again.")
        parser.add_argument("--dry-run", action="store_true", help="Count what would be sent without sending.")

    def handle(self, *args, **opts):
        r = overdue_reminders(every_days=opts["every"], dry_run=opts["dry_run"])
        self.stdout.write(self.style.SUCCESS(
            f"{r['overdue']} overdue | reminded {r['reminded']} (texts {r['sms_sent']}) | failed {r['failed']} | "
            f"waiting (reminded recently) {r['skipped_recent']} | no email or mobile {r['no_email']} | "
            f"finance summary {'sent' if r['summary_sent'] else 'not sent'}"
            + (" [dry run]" if opts["dry_run"] else "")))

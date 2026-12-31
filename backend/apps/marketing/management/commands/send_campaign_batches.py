from django.core.management.base import BaseCommand

from apps.marketing.services import send_batch


class Command(BaseCommand):
    help = "Send the next batch of queued campaign emails and texts. Run every few minutes from Task Scheduler / cron."

    def add_arguments(self, parser):
        parser.add_argument("--limit", type=int, default=50, help="Messages to send in this run (default 50).")

    def handle(self, *args, limit, **opts):
        r = send_batch(limit=limit)
        self.stdout.write(self.style.SUCCESS(f"sent {r['sent']} | failed {r['failed']} | skipped (unsubscribed) {r['skipped']}"))

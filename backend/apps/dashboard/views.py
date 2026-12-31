from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from . import services


class DashboardView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        days = request.query_params.get("days", "7")
        return Response(services.build(request.user, int(days) if days.isdigit() else 7))

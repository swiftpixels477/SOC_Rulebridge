from django.urls import path

from .views import (
    EnvironmentCheckView,
    EnvironmentView,
    RuleDetailView,
    RuleListView,
    RuleShipAllView,
    RuleShipView,
    ScanDetailView,
    ScanElasticView,
    ScanRetryView,
    ScanExportView,
    ScanListCreateView,
    ScanRulesView,
    ScanShipView,
)

urlpatterns = [
    path('scans/', ScanListCreateView.as_view(), name='scans'),
    path('scans/<int:pk>/', ScanDetailView.as_view(), name='scan-detail'),
    path('scans/<int:pk>/export/', ScanExportView.as_view(), name='scan-export'),
    path('scans/<int:pk>/ship/', ScanShipView.as_view(), name='scan-ship'),
    path('scans/<int:pk>/rules/', ScanRulesView.as_view(), name='scan-rules'),
    path('scans/<int:pk>/elastic/', ScanElasticView.as_view(), name='scan-elastic'),
    path('scans/<int:pk>/retry/', ScanRetryView.as_view(), name='scan-retry'),
    path('rules/', RuleListView.as_view(), name='rules'),
    path('rules/ship/', RuleShipAllView.as_view(), name='rules-ship-all'),
    path('rules/<int:pk>/', RuleDetailView.as_view(), name='rule-detail'),
    path('rules/<int:pk>/ship/', RuleShipView.as_view(), name='rule-ship'),
    path('environment/', EnvironmentView.as_view(), name='environment'),
    path('environment/check/', EnvironmentCheckView.as_view(), name='environment-check'),
]

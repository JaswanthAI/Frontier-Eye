import sys, os
sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..")))
import os
import re
import sys
sys.stdout.reconfigure(encoding='utf-8')

pages_dir = os.path.abspath(os.path.join(os.path.dirname(__file__), ".." if os.path.basename(os.path.dirname(__file__)) == "tests" else ".", "frontend", "src", "pages"))
page_files = [
    "LoginPage.tsx",
    "DashboardPage.tsx",
    "LiveSurveillancePage.tsx",
    "CameraManagementPage.tsx",
    "BorderMonitoringPage.tsx",
    "AIDetectionPage.tsx",
    "VideoEnhancementPage.tsx",
    "PersonMatchingPage.tsx",
    "AlertsPage.tsx",
    "IncidentInvestigationPage.tsx",
    "EventHistoryPage.tsx",
    "InfrastructureHealthPage.tsx",
    "AnalyticsPage.tsx",
    "ReportsPage.tsx",
    "SettingsPage.tsx",
    "VehiclesPage.tsx"
]

print("=== AUDIT OF ALL 15+ APPLICATION PAGES ===")
total_checked = 0
total_issues = 0

bad_tokens = [
    "Ã", "Â", "â", "\ufffd", "»", "undefined", "[object Object]", "NaN"
]

for pf in page_files:
    p = os.path.join(pages_dir, pf)
    if not os.path.exists(p):
        print(f"[FAIL] {pf} does not exist!")
        total_issues += 1
        continue
    
    total_checked += 1
    with open(p, "r", encoding="utf-8", errors="replace") as f:
        lines = f.readlines()
        
    page_issues = []
    for idx, line in enumerate(lines, 1):
        sline = line.strip()
        if sline.startswith("//") or sline.startswith("/*") or sline.startswith("*"):
            continue
        # Check for bad tokens in visible text or templates
        for bt in ["Ã", "Â", "â€”", "â€“", "â€¦", "\ufffd", "[object Object]"]:
            if bt in sline:
                page_issues.append((idx, bt, sline[:80]))
        # Check for literal undefined without fallback
        if " undefined " in sline or "undefined," in sline or "|| 'undefined'" in sline:
            page_issues.append((idx, "undefined", sline[:80]))
            
    if page_issues:
        print(f"[WARN] {pf} has {len(page_issues)} potential issues:")
        for idx, tok, snippet in page_issues[:3]:
            print(f"   Line {idx}: [{tok}] {snippet}")
        total_issues += len(page_issues)
    else:
        print(f"[PASS] {pf}: Clean (0 corrupted characters, 0 undefined values)")

print(f"\nAudit complete: {total_checked}/{len(page_files)} pages audited, {total_issues} issues found.")

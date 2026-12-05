"""Convert the 'DM keywords' sheet (exported as JSON rows from the Claude Sheet) into src/keywords.json.
Usage: python3 scripts/sheet_to_keywords.py rows.json > src/keywords.json
rows.json = {"1": [header...], "2": [Keyword, What, Guide, Video, Course, Practice, Ready], ...}
"""
import json, sys
TITLES = {"SQL":"SQL interview pack","PYTHON":"Python for DE pack","SPARK":"Spark pack","AIRFLOW":"Airflow pack","KAFKA":"Kafka pack",
 "DBT":"dbt pack","SNOWFLAKE":"Snowflake pack","DATABRICKS":"Databricks pack","DE":"data engineering interview pack",
 "PIPELINE":"data engineering starter pack","MEDALLION":"medallion architecture pack","SCD":"SCD guide","QUALITY":"data quality pack",
 "MODEL":"data modelling pack","DESIGN":"system design pack","ROADMAP":"data engineering roadmap","PRACTICE":"practice problems",
 "PROJECT":"project pack","RESUME":"resume review","MOCK":"mock interview","LABS":"cloud labs","AWS":"AWS pack","GCP":"GCP pack",
 "AI":"AI data engineering pack","ICEBERG":"Iceberg pack"}
# Common words: only trigger when the whole comment is just the keyword
STRICT = {"DE","AI","MODEL","DESIGN","PROJECT","PRACTICE","MOCK","LABS","QUALITY","RESUME"}
SKIP = {"YOUTUBE"}  # footer only, never a trigger
rows = json.load(open(sys.argv[1]))
out = {}
for n, r in sorted(rows.items(), key=lambda x: int(x[0])):
    if n == "1" or not r or not r[0]: continue
    kw = str(r[0]).strip().upper()
    if kw in SKIP: continue
    guide, video, course, practice = (r + [None]*7)[2:6]
    out[kw] = {"title": TITLES.get(kw, f"{kw} pack"), "guide": guide, "video": video, "course": course,
               "practice": practice if practice not in (guide,) else None, "strict": kw in STRICT}
print(json.dumps(out, indent=1, ensure_ascii=False))

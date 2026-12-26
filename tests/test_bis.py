from global_rates.collectors.bis import parse_bis_response


def test_parse_bis_sdmx_xml():
    body = """<?xml version='1.0'?>
    <message:GenericData xmlns:message='urn:test' xmlns:generic='urn:test2'>
      <message:DataSet><generic:Series><generic:SeriesKey>
        <generic:Value id='FREQ' value='M'/><generic:Value id='REF_AREA' value='US'/>
      </generic:SeriesKey><generic:Obs><generic:ObsDimension value='2024-01'/>
        <generic:ObsValue value='5.5'/></generic:Obs></generic:Series></message:DataSet>
    </message:GenericData>"""
    rows = parse_bis_response(body, source_url="https://stats.bis.org/test", collection_time="2026-01-01T00:00:00+00:00")
    assert len(rows) == 1
    assert rows[0].country_code == "USA"
    assert rows[0].observation_date == "2024-01-01"
    assert rows[0].rate_value == 5.5
    assert rows[0].source_series_id == "M.US"


def test_parse_bis_csv_missing_is_null():
    body = "FREQ,REF_AREA,TIME_PERIOD,OBS_VALUE\nM,GB,2024-02,..\n"
    rows = parse_bis_response(body, source_url="https://stats.bis.org/test")
    assert rows[0].country_code == "GBR"
    assert rows[0].rate_value is None

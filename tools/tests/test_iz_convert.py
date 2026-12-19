"""IZSuite step-2 converter tests. Run: python3 -m unittest discover -s tools/tests -v"""
import json
import struct
import sys
import tempfile
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import iz_convert as iz  # noqa: E402

A2L = """
/begin PROJECT P "test"
/begin MODULE M "test"
  /begin RECORD_LAYOUT RL_UWORD
    FNC_VALUES 1 UWORD COLUMN_DIR DIRECT
  /end RECORD_LAYOUT
  /begin RECORD_LAYOUT RL_FLOAT
    FNC_VALUES 1 FLOAT32_IEEE COLUMN_DIR DIRECT
  /end RECORD_LAYOUT
  /begin COMPU_METHOD CM_PCT "pct" RAT_FUNC "%6.2" "%"
    COEFFS 0 1 0 0 0 256
  /end COMPU_METHOD
  /begin AXIS_PTS AX_RPM "rpm" 0x80001000 NO_INPUT_QUANTITY RL_UWORD 0 CM_PCT 4 0 8000
  /end AXIS_PTS
  /begin CHARACTERISTIC KF_TEST "pedal test" MAP 0x80002000 RL_UWORD 0 CM_PCT
    /begin AXIS_DESCR STD_AXIS NO_INPUT_QUANTITY CM_PCT 4 0 8000
      AXIS_PTS_REF AX_RPM
    /end AXIS_DESCR
    /begin AXIS_DESCR STD_AXIS NO_INPUT_QUANTITY CM_PCT 3 0 100
    /end AXIS_DESCR
    MATRIX_DIM 4 3
  /end CHARACTERISTIC
  /begin CHARACTERISTIC KL_FLOAT "float curve" CURVE 0x80003000 RL_FLOAT 0 CM_PCT
    MATRIX_DIM 4 1
  /end CHARACTERISTIC
  /begin CHARACTERISTIC C_SCALAR "scalar" VALUE 0x80004000 RL_UWORD 0 CM_PCT
  /end CHARACTERISTIC
/end MODULE
/end PROJECT
"""

DCM = """KONSERVIERUNG_FORMAT 2.0
KENNFELD KF_TEST 3 x 4
  WERT 0 10 20 30
  WERT 40 50 60 70
  WERT 80 90 95 100
END
KENNLINIE KL_ONLY 2
  WERT 1.5 2.5
END
FESTWERTEBLOCK BLK_TEST 3
  WERT 7 8 9
END
FESTWERT C_TEST
  WERT 42
END
"""

KP_TEXT = """; comment line
KF_TEST 0x00002000
KL_CURVE 0x00002100 some note
KF_TEST 0x00002000
not a map line
"""


class ConvertSynthetic(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.dir = Path(self.tmp.name)
        self.binary = self.dir / "rom.bin"
        self.binary.write_bytes(bytes(0x10000))

    def tearDown(self):
        self.tmp.cleanup()

    def convert(self, name, text, **kw):
        p = self.dir / name
        p.write_text(text)
        out, binary = iz.convert(p, binary_path=str(self.binary), **kw)
        return out

    def test_a2l_map_rebased_scaled_float_and_value_skipped(self):
        out = self.convert("test.a2l", A2L)
        self.assertEqual(out["format"], "A2L")
        self.assertEqual(out["total_maps"], 1)
        m = out["maps"][0]
        self.assertEqual(m["name"], "KF_TEST")
        self.assertEqual(m["address"], 0x2000)  # 0x80002000 segment stripped
        self.assertEqual(m["dimensions"], {"TwoDimensional": {"rows": 3, "cols": 4}})
        self.assertEqual(m["size"], 3 * 4 * 2)
        self.assertEqual(m["data_type"], "UInt16")
        self.assertAlmostEqual(m["correction_factor"], 1 / 256)
        self.assertEqual(m["unit"], "%")
        self.assertEqual(m["external_source"], "A2L")
        skipped = out["iz_report"]["skipped"]
        self.assertEqual(skipped["dtype_f32_not_editable_in_editor"], 1)
        self.assertEqual(skipped["value_scalar_not_included"], 1)
        self.assertIn("CHECKSUM WARNING", out["iz_report"]["checksum_warning"])

    def test_dcm_alone_emits_no_address_zero_maps(self):
        out = self.convert("test.dcm", DCM)
        self.assertEqual(out["format"], "DCM")
        self.assertEqual(out["maps"], [])
        self.assertEqual(out["iz_report"]["dcm_overlay"]["entries"], 4)

    def test_dcm_overlay_by_name(self):
        dcm = self.dir / "overlay.dcm"
        dcm.write_text(DCM)
        out = self.convert("test.a2l", A2L, overlay_path=str(dcm))
        m = out["maps"][0]
        self.assertEqual(m["dcm_values"],
                         [0, 10, 20, 30, 40, 50, 60, 70, 80, 90, 95, 100])
        ov = out["iz_report"]["dcm_overlay"]
        self.assertEqual(ov["matched"], 1)
        self.assertEqual(ov["unmatched"], ["KL_ONLY", "BLK_TEST", "C_TEST"])

    def test_kp_text_candidates_deduped(self):
        out = self.convert("pack.kp", KP_TEXT)
        self.assertEqual(out["format"], "KP")
        self.assertEqual([m["name"] for m in out["maps"]], ["KF_TEST", "KL_CURVE"])
        self.assertEqual(out["maps"][0]["address"], 0x2000)
        self.assertIn("size/scaling not decoded", out["maps"][0]["description"])

    def test_json_flat_key_mappack(self):
        pack = {"maps": [{
            "Name": "Boost target", "FolderName": "Turbo", "DataOrg": "eHiLo",
            "bSigned": "0", "Columns": "16", "Rows": "12",
            "Fieldvalues.Unit": "mbar", "Fieldvalues.Factor": "0.1",
            "Fieldvalues.Offset": "0", "Fieldvalues.StartAddr.Cpu": "$2000",
            "AxisX.Name": "RPM", "AxisX.Factor": "1", "AxisX.DataAddr.Cpu": "$1000",
            "AxisY.Name": "IQ", "AxisY.Factor": "0.01", "AxisY.DataAddr.Cpu": "$1100",
        }, {
            "Name": "Outside", "DataOrg": "eLoHi", "Columns": "16", "Rows": "16",
            "Fieldvalues.StartAddr.Cpu": "$FFFF00",
        }]}
        out = self.convert("pack.json", json.dumps(pack))
        self.assertEqual(out["total_maps"], 1)
        m = out["maps"][0]
        self.assertEqual(m["address"], 0x2000)
        self.assertEqual(m["dimensions"], {"TwoDimensional": {"rows": 12, "cols": 16}})
        self.assertNotIn("is_little_endian", m)  # eHiLo
        self.assertEqual(m["x_axis_address"], 0x1000)
        self.assertEqual(out["iz_report"]["skipped"]["outside_rom"], 1)
        self.assertEqual(out["byte_order"], "hilo")


OLS = Path.home() / "workspace/user/files/BMW_N20_-_2.0T-184HP-BOSCH_MEV1746.ols"


@unittest.skipUnless(OLS.is_file(), "real N20 OLS not present")
class ConvertRealOls(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.out, cls.binary = iz.convert(OLS)

    def test_extracted_binary_size(self):
        self.assertEqual(len(self.binary), 4194300)

    def test_definitions_count_and_skips(self):
        self.assertEqual(self.out["format"], "OLS")
        self.assertEqual(self.out["byte_order"], "lohi")
        self.assertEqual(self.out["total_maps"], 2874)
        skipped = self.out["iz_report"]["skipped"]
        self.assertEqual(skipped["dtype_f32_not_editable_in_editor"], 6)
        self.assertGreater(skipped["value_scalar_not_included"], 19000)
        self.assertEqual(self.out["iz_report"]["definitions_in"],
                         self.out["total_maps"] + sum(skipped.values()))

    def test_kf_pedal_2_present_address_size_axes(self):
        m = next(x for x in self.out["maps"] if x["name"] == "KF_PEDAL_2")
        self.assertEqual(m["address"], 1717306)
        self.assertEqual(m["dimensions"], {"TwoDimensional": {"rows": 12, "cols": 12}})
        self.assertEqual(m["size"], 288)
        self.assertEqual(m["data_type"], "UInt16")
        self.assertTrue(m["is_little_endian"])
        self.assertAlmostEqual(m["correction_factor"], 0.00390625)
        # Transposed for the editor: pedal on X, rpm on Y, cells correct.
        self.assertTrue(m["iz_transposed"])
        self.assertEqual(m["y_axis_values"],
                         [500, 700, 1000, 1500, 2000, 2500, 3000, 3500,
                          4000, 4500, 5500, 6500])
        self.assertAlmostEqual(m["x_axis_values"][-1], 58.0078125)
        # Editor row-major cell (rpm=500 row 0, pedal=58% col 11) = 100%.
        raw = struct.unpack_from("<H", self.binary, m["address"] + (0 * 12 + 11) * 2)[0]
        self.assertAlmostEqual(raw * m["correction_factor"], 100.0)

    def test_all_emitted_maps_editable_and_in_rom(self):
        for m in self.out["maps"]:
            self.assertIn(m["data_type"], ("UInt8", "Int8", "UInt16", "Int16"))
            self.assertLessEqual(m["address"] + m["size"], len(self.binary))


if __name__ == "__main__":
    unittest.main()

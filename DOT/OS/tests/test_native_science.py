import unittest
import native_science as s


class ScienceTests(unittest.TestCase):
    def test_calculations(self):
        self.assertEqual(s.arithmetic("0.1","add","0.2")["value"], "0.3")
        self.assertEqual(s.compound(100,10,1,1)["future_value"], "110.00")
        self.assertEqual(s.describe([1,2,3])["median"], 2)
        self.assertEqual(s.elapsed_days("2024-02-28","2024-03-01")["days"], 2)
        self.assertAlmostEqual(s.convert(32,"degF","degC")["value"], 0)
        self.assertAlmostEqual(s.distance(0,0,0,1)["kilometers"], 111.31949, places=4)
        self.assertIn("2026-12-07T07:",s.daylight(42.726,-87.78,"2026-12-07","America/Chicago")["calculated_sunrise"])
        self.assertAlmostEqual(s.fit_line([1,2,3],[2,4,6],4)["prediction"],8)
        self.assertEqual(s.quadratic_minimum(1,-4,0,-10,10)["x"],2)

    def test_invalid(self):
        with self.assertRaises(ValueError):
            s.distance(100,0,0,0)
        with self.assertRaises(ValueError):
            s.fit_line([1,1],[2,4],4)

    def test_additional_science(self):
        self.assertEqual(s.integrate_samples([0,1,2],[0,2,4])["integral"],4)
        self.assertEqual(s.polynomial_derivative([2,-3,5])["coefficients_descending"],[4,-3])
        self.assertEqual(s.loan_payment(1200,0,12)["monthly_principal_and_interest"],100)
        self.assertAlmostEqual(s.loan_payment(200000,6,360)["monthly_principal_and_interest"],1199.10)
        self.assertEqual(s.interpret_date("tomorrow","2024-02-28")["date"],"2024-02-29")
        self.assertIn("Christmas",s.holiday_lookup("2026-12-25","US","WI")["public_holiday"])
        with self.assertRaises(ValueError):
            s.integrate_samples([1,1],[0,1])

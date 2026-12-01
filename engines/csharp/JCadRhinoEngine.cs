// J CAD v8.0 — C# (.NET 8) RhinoCommon / Rhino3dm Sub-Nanometer NURBS & Indian Jewellery Engine
using System;
using System.IO;
using Rhino.FileIO;
using Rhino.Geometry;

namespace JCadStudio.Engines
{
    public sealed class JCadParams
    {
        public string JewelryType { get; set; } = "ring";
        public string Subtype { get; set; } = "solitaire";
        public string Metal { get; set; } = "22k_indian_916";
        public string BandProfile { get; set; } = "court";
        public double InnerRadiusMm { get; set; } = 8.753521870; // Indian Size 16
        public double WallThicknessMm { get; set; } = 1.600000000;
        public double BandWidthMm { get; set; } = 2.400000000;
        public double StoneDiameterMm { get; set; } = 6.500000000;
        public double PavilionAngleDeg { get; set; } = 40.8;
        public double ShrinkageFactor { get; set; } = 1.026167266;
        public bool ApplyCastingShrinkage { get; set; } = false;
    }

    public static class IndianSizing
    {
        public static double IndianRingSizeToDiameterMm(int indianSize)
        {
            double circumferenceMm = 39.0 + Math.Clamp(indianSize, 1, 30);
            return circumferenceMm / Math.PI;
        }

        public static double IndianBangleCodeToDiameterMm(string code) => code switch
        {
            "2-2" => 53.975000000,
            "2-4" => 57.150000000,
            "2-6" => 60.325000000,
            "2-8" => 63.500000000,
            "2-10" => 66.675000000,
            "2-12" => 69.850000000,
            _ => 60.325000000,
        };

        public static double GramsToTola(double grams) => grams / 11.6638038;
        public static double CaratsToRatti(double carats) => carats / 0.91;
    }

    public static class JCadRhinoEngine
    {
        public static File3dm BuildMaster3dm(JCadParams spec)
        {
            var doc = new File3dm();
            doc.Settings.ModelUnitSystem = Rhino.UnitSystem.Millimeters;
            doc.Settings.ModelAbsoluteTolerance = 1e-9; // 0.000000001 mm tolerance

            int metalLayer = doc.AllLayers.AddLayer($"Metal_{spec.Metal}", System.Drawing.Color.Gold);
            int galleryLayer = doc.AllLayers.AddLayer("Gallery_Rails", System.Drawing.Color.Silver);
            int gemLayer = doc.AllLayers.AddLayer("Gemstones_58Facet", System.Drawing.Color.DeepSkyBlue);

            double scale = spec.ApplyCastingShrinkage ? spec.ShrinkageFactor : 1.0;
            double majorR = (spec.InnerRadiusMm + spec.WallThicknessMm * 0.5) * scale;
            double tubeR = (spec.WallThicknessMm * 0.5) * scale;

            var torus = new Torus(Plane.WorldXY, majorR, tubeR);
            var nurbs = torus.ToNurbsSurface();
            if (nurbs != null)
            {
                var xform = Transform.Scale(Plane.WorldXY, 1.0, 1.0, spec.BandWidthMm / Math.Max(0.5, spec.WallThicknessMm));
                nurbs.Transform(xform);
                doc.Objects.AddSurface(nurbs, new Rhino.DocObjects.ObjectAttributes { LayerIndex = metalLayer, Name = $"{spec.JewelryType}_Shank" });
            }

            if (spec.StoneDiameterMm > 0.2)
            {
                double gemR = (spec.StoneDiameterMm * 0.5) * scale;
                double pavDepth = gemR * Math.Tan(spec.PavilionAngleDeg * Math.PI / 180.0);
                var gemOrigin = new Point3d(0, (majorR + tubeR + gemR * 0.45), 0);

                // Gallery under-rail torus
                var rail = new Torus(new Plane(new Point3d(0, majorR + tubeR * 0.9, 0), Vector3d.YAxis), gemR * 0.9, 0.32);
                doc.Objects.AddSurface(rail.ToNurbsSurface(), new Rhino.DocObjects.ObjectAttributes { LayerIndex = galleryLayer, Name = "Under_Gallery_Rail" });

                var gemCone = new Cone(new Plane(gemOrigin, Vector3d.YAxis), -pavDepth, gemR);
                doc.Objects.AddBrep(gemCone.ToBrep(true), new Rhino.DocObjects.ObjectAttributes { LayerIndex = gemLayer, Name = "Center_Gemstone_GIA" });
            }

            return doc;
        }

        public static byte[] ExportMaster3dmBytes(JCadParams spec)
        {
            var doc = BuildMaster3dm(spec);
            string tmp = Path.Combine(Path.GetTempPath(), $"jcad_{Guid.NewGuid():N}.3dm");
            doc.Write(tmp, 8);
            byte[] bytes = File.ReadAllBytes(tmp);
            File.Delete(tmp);
            return bytes;
        }
    }
}

// J CAD v9.2 — C# (.NET 8) RhinoCommon / Rhino3dm Sub-Nanometer NURBS, Polly Resilience & Indian Jewellery Engine
using System;
using System.IO;
using System.Net.Http;
using System.Threading;
using System.Threading.Tasks;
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
        private static readonly double[] Is1417CircumferenceMm =
        {
            44.9, 45.9, 47.1, 48.1, 49.0, 50.0, 50.9, 51.8, 52.8, 54.0, 55.0,
            55.9, 56.9, 57.8, 59.1, 60.0, 60.9, 61.9, 62.8, 63.8, 64.7, 66.0
        };

        public static double IndianRingSizeToDiameterMm(int indianSize)
        {
            double circumferenceMm = 39.0 + Math.Clamp(indianSize, 1, 30);
            return circumferenceMm / Math.PI;
        }

        public static double ReverseBisIs1417(double circumferenceMm)
        {
            if (circumferenceMm <= Is1417CircumferenceMm[0]) return 5.0;
            for (int i = 0; i < Is1417CircumferenceMm.Length - 1; i++)
            {
                if (circumferenceMm >= Is1417CircumferenceMm[i] && circumferenceMm <= Is1417CircumferenceMm[i + 1])
                {
                    return 5.0 + i + (circumferenceMm - Is1417CircumferenceMm[i]) /
                           (Is1417CircumferenceMm[i + 1] - Is1417CircumferenceMm[i]);
                }
            }
            return 26.0;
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

    public sealed class JCadGatewayBridge : IAsyncDisposable
    {
        private readonly HttpClient _http;
        private int _consecutiveFailures;
        private DateTime _circuitOpenUntil = DateTime.MinValue;

        public JCadGatewayBridge(string gatewayUrl = "http://localhost:3000")
        {
            var handler = new SocketsHttpHandler
            {
                PooledConnectionLifetime = TimeSpan.FromMinutes(10),
                EnableMultipleHttp2Connections = true,
                MaxConnectionsPerServer = 32,
            };
            _http = new HttpClient(handler) { BaseAddress = new Uri(gatewayUrl), Timeout = TimeSpan.FromSeconds(60) };
        }

        public async Task<byte[]> CompressStlWithRetryAsync(string payloadJson, CancellationToken ct = default)
        {
            if (DateTime.UtcNow < _circuitOpenUntil)
                throw new InvalidOperationException("Gateway circuit breaker open; retry after cooldown.");

            for (int attempt = 0; attempt < 3; attempt++)
            {
                try
                {
                    using var content = new StringContent(payloadJson, System.Text.Encoding.UTF8, "application/json");
                    using var resp = await _http.PostAsync("/api/cad/compress", content, ct);
                    resp.EnsureSuccessStatusCode();
                    _consecutiveFailures = 0;
                    return await resp.Content.ReadAsByteArrayAsync(ct);
                }
                catch when (attempt < 2)
                {
                    if (Interlocked.Increment(ref _consecutiveFailures) >= 5)
                        _circuitOpenUntil = DateTime.UtcNow.AddSeconds(30);
                    await Task.Delay((int)(200 * Math.Pow(2, attempt)), ct);
                }
            }
            return Array.Empty<byte>();
        }

        public ValueTask DisposeAsync()
        {
            _http.Dispose();
            return ValueTask.CompletedTask;
        }
    }
}

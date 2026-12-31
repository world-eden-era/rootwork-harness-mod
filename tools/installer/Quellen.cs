// Erzeugt von scripts/installer-quellen.mjs aus tools/installer/quellen.json (nie von Hand ändern). Stand 2026-11-14.
// Jede Zeile: Werkzeug, Version, offizielle Adresse, SHA-256 aus der veröffentlichten Prüfsummendatei, Art, Zielordner unter ...\RootworkKI\werkzeuge, Größe in Byte.
namespace RootworkInstaller
{
    public class Quelle
    {
        public string Id, Titel, Version, Url, Sha256, Art, Ziel;
        public long Groesse;
        public Quelle(string id, string titel, string version, string url, string sha256, string art, string ziel, long groesse)
        {
            Id = id; Titel = titel; Version = version; Url = url; Sha256 = sha256; Art = art; Ziel = ziel; Groesse = groesse;
        }
    }

    public static class Quellen
    {
        public const string Erzeugt = "2026-11-14";
        public const string ClaudeBasis = "https://downloads.claude.ai/claude-code-releases";

        public static readonly Quelle[] X64 = new Quelle[]
        {
            new Quelle("node", "Node.js", "26.13.1", "https://nodejs.org/dist/v26.13.1/node-v26.13.1-win-x64.zip", "e2edda75bfb089654705cf65a13b58933bfd5f57148e8ebda916f58a2474f1f7", "zip", "node", 41166246L),
            new Quelle("git", "Git", "2.56.1", "https://github.com/git-for-windows/git/releases/download/v2.56.1.windows.1/PortableGit-2.56.1-64-bit.7z.exe", "9dd04a608ceb5f6ab32a73709e0ecb159d211da71b697c45ff81f6dd0c6b49c7", "selbstentpacker", "git", 60125512L),
            new Quelle("gh", "GitHub CLI", "2.104.0", "https://github.com/cli/cli/releases/download/v2.104.0/gh_2.104.0_windows_amd64.zip", "08c06d10482f12c478018cd259f64acbd5f625712cadf331aad19ba973c879e5", "zip", "gh", 15169772L),
        };

        public static readonly Quelle[] Arm64 = new Quelle[]
        {
            new Quelle("node", "Node.js", "26.13.1", "https://nodejs.org/dist/v26.13.1/node-v26.13.1-win-arm64.zip", "181ebe431b90787113a9e4fc80d38ce86d37888a353a0386de44d2872e48cb97", "zip", "node", 37036542L),
            new Quelle("git", "Git", "2.56.1", "https://github.com/git-for-windows/git/releases/download/v2.56.1.windows.1/PortableGit-2.56.1-arm64.7z.exe", "0dca0d9f760924a7e6752235d7dd6eb1a9b508ee714b6ed15d89252e5a58c5c9", "selbstentpacker", "git", 59677240L),
            new Quelle("gh", "GitHub CLI", "2.104.0", "https://github.com/cli/cli/releases/download/v2.104.0/gh_2.104.0_windows_arm64.zip", "d56fbf5b9ad32e5985e3e7e1d8f4d28ae2994618986cd2cba9b50ac710dffe01", "zip", "gh", 13617206L),
        };
    }
}

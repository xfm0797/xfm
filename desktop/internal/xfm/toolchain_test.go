package xfm

import "testing"

func TestVersionAtLeast(t *testing.T) {
	cases := []struct {
		current, minimum string
		want             bool
	}{
		{"0.4.25", "0.4.19", true},
		{"0.4.19", "0.4.19", true},
		{"v0.4.19\n", "0.4.19", true},
		{"0.4.18", "0.4.19", false},
		{"0.4.9", "0.4.19", false},
		{"0.5.0", "0.4.19", true},
		{"1.0.0", "0.99.99", true},
		{"unknown", "0.4.19", false},
		{"", "0.4.19", false},
	}
	for _, c := range cases {
		if got := VersionAtLeast(c.current, c.minimum); got != c.want {
			t.Errorf("VersionAtLeast(%q, %q) = %v, want %v", c.current, c.minimum, got, c.want)
		}
	}
}

func TestParseVersion(t *testing.T) {
	v, ok := ParseVersion("xfm 0.4.25")
	if !ok || v != [3]int{0, 4, 25} {
		t.Fatalf("ParseVersion = %v, %v", v, ok)
	}
	if _, ok := ParseVersion("dev"); ok {
		t.Fatal("non-semver string should not parse")
	}
}

func TestFindNpmReturnsCommand(t *testing.T) {
	if _, err := FindNode(); err != nil {
		t.Skip("node not available")
	}
	npm, err := FindNpm("")
	if err != nil {
		t.Fatalf("FindNpm: %v", err)
	}
	if npm.Exe == "" {
		t.Fatal("empty npm executable")
	}
	if root := GlobalRoot(""); root == "" {
		t.Fatal("GlobalRoot returned empty path")
	}
}

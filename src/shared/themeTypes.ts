export interface LongwangThemeTokens {
	bgVoid: string;
	bgPanel: string;
	bgElevated: string;
	border: string;
	text: string;
	muted: string;
	jade: string;
	amber: string;
	cinnabar: string;
	scrollbarThumb: string;
	scrollbarTrack: string;
	accentGlow?: string;
	buttonBg?: string;
	buttonHoverBg?: string;
	buttonText?: string;
	menuBg?: string;
	menuBorder?: string;
	menuHoverBg?: string;
	winBtnBg?: string;
	winBtnHoverBg?: string;
	winCloseHoverBg?: string;
	sealBg?: string;
	sealBorder?: string;
}

export interface LongwangSyntaxColors {
	keyword: string;
	fn: string;
	type: string;
	string: string;
	number: string;
	comment: string;
	operator: string;
	invalid: string;
}

export interface LongwangTheme {
	format: "longwang-theme/v1";
	id: string;
	name: string;
	hanzi: string;
	author: string;
	mode: "dark" | "light";
	builtin?: boolean;
	filePath?: string;
	backdropOpacity?: number;
	radiusStyle?: "sharp" | "imperial" | "pill";
	tokens: LongwangThemeTokens;
	syntax: LongwangSyntaxColors;
}

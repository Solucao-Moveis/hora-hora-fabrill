export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "14.5"
  }
  public: {
    Tables: {
      item_corridas: {
        Row: {
          created_at: string
          created_by: string | null
          day: string
          end_slot: number | null
          fora_do_plano: boolean
          id: string
          item_id: string
          machine_id: string
          qtd_ultima_hora: number | null
          start_slot: number
          updated_at: string
        }
        Insert: {
          created_at?: string
          created_by?: string | null
          day: string
          end_slot?: number | null
          fora_do_plano?: boolean
          id?: string
          item_id: string
          machine_id: string
          qtd_ultima_hora?: number | null
          start_slot: number
          updated_at?: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          day?: string
          end_slot?: number | null
          fora_do_plano?: boolean
          id?: string
          item_id?: string
          machine_id?: string
          qtd_ultima_hora?: number | null
          start_slot?: number
          updated_at?: string
        }
        Relationships: []
      }
      plano_itens: {
        Row: {
          area_id: string
          created_at: string
          created_by: string | null
          day: string
          id: string
          item_id: string
          machine_id: string | null
          quantidade: number
          updated_at: string
        }
        Insert: {
          area_id: string
          created_at?: string
          created_by?: string | null
          day: string
          id?: string
          item_id: string
          machine_id?: string | null
          quantidade: number
          updated_at?: string
        }
        Update: {
          area_id?: string
          created_at?: string
          created_by?: string | null
          day?: string
          id?: string
          item_id?: string
          machine_id?: string | null
          quantidade?: number
          updated_at?: string
        }
        Relationships: []
      }
      items: {
        Row: {
          code: string
          code_key: string
          created_at: string
          created_by: string | null
          description: string | null
          id: string
          updated_at: string
        }
        Insert: {
          code: string
          created_at?: string
          created_by?: string | null
          description?: string | null
          id?: string
          updated_at?: string
        }
        Update: {
          code?: string
          created_at?: string
          created_by?: string | null
          description?: string | null
          id?: string
          updated_at?: string
        }
        Relationships: []
      }
      area_day_people: {
        Row: {
          area_id: string
          created_at: string
          created_by: string | null
          day: string
          id: string
          machine_id: string | null
          people: number
          updated_at: string
        }
        Insert: {
          area_id: string
          created_at?: string
          created_by?: string | null
          day: string
          id?: string
          machine_id?: string | null
          people: number
          updated_at?: string
        }
        Update: {
          area_id?: string
          created_at?: string
          created_by?: string | null
          day?: string
          id?: string
          machine_id?: string | null
          people?: number
          updated_at?: string
        }
        Relationships: []
      }
      areas: {
        Row: {
          created_at: string
          id: string
          mode: string
          name: string
          por_posto: boolean
          slug: string
          sort_order: number
        }
        Insert: {
          created_at?: string
          id?: string
          mode?: string
          name: string
          por_posto?: boolean
          slug: string
          sort_order?: number
        }
        Update: {
          created_at?: string
          id?: string
          mode?: string
          name?: string
          por_posto?: boolean
          slug?: string
          sort_order?: number
        }
        Relationships: []
      }
      prototype_tasks: {
        Row: {
          area_id: string
          created_at: string
          created_by: string | null
          description: string
          id: string
          observation: string | null
          status: string
          task_date: string
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          area_id: string
          created_at?: string
          created_by?: string | null
          description: string
          id?: string
          observation?: string | null
          status?: string
          task_date: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          area_id?: string
          created_at?: string
          created_by?: string | null
          description?: string
          id?: string
          observation?: string | null
          status?: string
          task_date?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "prototype_tasks_area_id_fkey"
            columns: ["area_id"]
            isOneToOne: false
            referencedRelation: "areas"
            referencedColumns: ["id"]
          },
        ]
      }
      collaborators: {
        Row: {
          active: boolean
          area_id: string
          created_at: string
          id: string
          name: string
          updated_at: string
        }
        Insert: {
          active?: boolean
          area_id: string
          created_at?: string
          id?: string
          name: string
          updated_at?: string
        }
        Update: {
          active?: boolean
          area_id?: string
          created_at?: string
          id?: string
          name?: string
          updated_at?: string
        }
        Relationships: []
      }
      machine_operators: {
        Row: {
          collaborator_id: string | null
          id: string
          log_date: string
          machine_id: string
          operator_name: string
          updated_at: string
        }
        Insert: {
          collaborator_id?: string | null
          id?: string
          log_date: string
          machine_id: string
          operator_name: string
          updated_at?: string
        }
        Update: {
          collaborator_id?: string | null
          id?: string
          log_date?: string
          machine_id?: string
          operator_name?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "machine_operators_machine_id_fkey"
            columns: ["machine_id"]
            isOneToOne: false
            referencedRelation: "machines"
            referencedColumns: ["id"]
          },
        ]
      }
      machines: {
        Row: {
          area_id: string
          created_at: string
          id: string
          name: string
          sort_order: number
        }
        Insert: {
          area_id: string
          created_at?: string
          id?: string
          name: string
          sort_order?: number
        }
        Update: {
          area_id?: string
          created_at?: string
          id?: string
          name?: string
          sort_order?: number
        }
        Relationships: [
          {
            foreignKeyName: "machines_area_id_fkey"
            columns: ["area_id"]
            isOneToOne: false
            referencedRelation: "areas"
            referencedColumns: ["id"]
          },
        ]
      }
      meta_justifications: {
        Row: {
          created_at: string
          created_by: string | null
          id: string
          justification: string
          justification_date: string
          machine_id: string
          updated_at: string
        }
        Insert: {
          created_at?: string
          created_by?: string | null
          id?: string
          justification: string
          justification_date: string
          machine_id: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          id?: string
          justification?: string
          justification_date?: string
          machine_id?: string
          updated_at?: string
        }
        Relationships: []
      }
      overtime_days: {
        Row: {
          created_at: string
          created_by: string | null
          day: string
          enabled: boolean
          id: string
          updated_at: string
        }
        Insert: {
          created_at?: string
          created_by?: string | null
          day: string
          enabled?: boolean
          id?: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          day?: string
          enabled?: boolean
          id?: string
          updated_at?: string
        }
        Relationships: []
      }
      production_deviations: {
        Row: {
          action_plan: string | null
          action_responsible: string | null
          area_id: string
          created_at: string
          created_by: string | null
          deviation: string
          deviation_date: string
          deviation_time: string
          id: string
          item_code: string
          machine_id: string | null
          operator_name: string | null
          photos: string[]
          piece_weight: number
          quantity: number
          total_weight: number | null
          updated_at: string
        }
        Insert: {
          action_plan?: string | null
          action_responsible?: string | null
          area_id: string
          created_at?: string
          created_by?: string | null
          deviation: string
          deviation_date: string
          deviation_time: string
          id?: string
          item_code: string
          machine_id?: string | null
          operator_name?: string | null
          photos?: string[]
          piece_weight?: number
          quantity?: number
          total_weight?: number | null
          updated_at?: string
        }
        Update: {
          action_plan?: string | null
          action_responsible?: string | null
          area_id?: string
          created_at?: string
          created_by?: string | null
          deviation?: string
          deviation_date?: string
          deviation_time?: string
          id?: string
          item_code?: string
          machine_id?: string | null
          operator_name?: string | null
          photos?: string[]
          piece_weight?: number
          quantity?: number
          total_weight?: number | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "production_deviations_area_id_fkey"
            columns: ["area_id"]
            isOneToOne: false
            referencedRelation: "areas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "production_deviations_machine_id_fkey"
            columns: ["machine_id"]
            isOneToOne: false
            referencedRelation: "machines"
            referencedColumns: ["id"]
          },
        ]
      }
      production_entries: {
        Row: {
          created_by: string | null
          entry_date: string
          hour_slot: number
          id: string
          machine_id: string
          observation: string | null
          origem: string
          qtd_codi: number | null
          quantity: number
          updated_at: string
        }
        Insert: {
          created_by?: string | null
          entry_date: string
          hour_slot: number
          id?: string
          machine_id: string
          observation?: string | null
          origem?: string
          qtd_codi?: number | null
          quantity?: number
          updated_at?: string
        }
        Update: {
          created_by?: string | null
          entry_date?: string
          hour_slot?: number
          id?: string
          machine_id?: string
          observation?: string | null
          origem?: string
          qtd_codi?: number | null
          quantity?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "production_entries_machine_id_fkey"
            columns: ["machine_id"]
            isOneToOne: false
            referencedRelation: "machines"
            referencedColumns: ["id"]
          },
        ]
      }
      production_goals: {
        Row: {
          created_by: string | null
          goal: number
          goal_date: string
          id: string
          machine_id: string
          updated_at: string
        }
        Insert: {
          created_by?: string | null
          goal: number
          goal_date: string
          id?: string
          machine_id: string
          updated_at?: string
        }
        Update: {
          created_by?: string | null
          goal?: number
          goal_date?: string
          id?: string
          machine_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "production_goals_machine_id_fkey"
            columns: ["machine_id"]
            isOneToOne: false
            referencedRelation: "machines"
            referencedColumns: ["id"]
          },
        ]
      }
      profiles: {
        Row: {
          created_at: string
          email: string | null
          full_name: string | null
          id: string
        }
        Insert: {
          created_at?: string
          email?: string | null
          full_name?: string | null
          id: string
        }
        Update: {
          created_at?: string
          email?: string | null
          full_name?: string | null
          id?: string
        }
        Relationships: []
      }
      user_areas: {
        Row: {
          area_id: string
          user_id: string
        }
        Insert: {
          area_id: string
          user_id: string
        }
        Update: {
          area_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "user_areas_area_id_fkey"
            columns: ["area_id"]
            isOneToOne: false
            referencedRelation: "areas"
            referencedColumns: ["id"]
          },
        ]
      }
      user_roles: {
        Row: {
          id: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Insert: {
          id?: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Update: {
          id?: string
          role?: Database["public"]["Enums"]["app_role"]
          user_id?: string
        }
        Relationships: []
      }
      viewer_tokens: {
        Row: {
          active: boolean
          created_at: string
          created_by: string | null
          id: string
          name: string
          token: string
        }
        Insert: {
          active?: boolean
          created_at?: string
          created_by?: string | null
          id?: string
          name: string
          token: string
        }
        Update: {
          active?: boolean
          created_at?: string
          created_by?: string | null
          id?: string
          name?: string
          token?: string
        }
        Relationships: []
      }
      tv_screens: {
        Row: {
          active: boolean
          area_id: string
          area_id_2: string | null
          created_at: string
          created_by: string | null
          id: string
          name: string
          token: string
        }
        Insert: {
          active?: boolean
          area_id: string
          area_id_2?: string | null
          created_at?: string
          created_by?: string | null
          id?: string
          name: string
          token: string
        }
        Update: {
          active?: boolean
          area_id?: string
          area_id_2?: string | null
          created_at?: string
          created_by?: string | null
          id?: string
          name?: string
          token?: string
        }
        Relationships: [
          {
            foreignKeyName: "tv_screens_area_id_fkey"
            columns: ["area_id"]
            isOneToOne: false
            referencedRelation: "areas"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      v_producao_dia: {
        Row: {
          entry_date: string
          machine_id: string
          quantity: number
        }
        Relationships: []
      }
    }
    Functions: {
      has_role: {
        Args: {
          _role: Database["public"]["Enums"]["app_role"]
          _user_id: string
        }
        Returns: boolean
      }
      is_admin: { Args: { _user_id: string }; Returns: boolean }
      merge_items: { Args: { p_de: string; p_para: string }; Returns: number }
      is_pcp: { Args: { _user_id: string }; Returns: boolean }
      is_qualidade: { Args: { _user_id: string }; Returns: boolean }
      user_can_access_area: {
        Args: { _area_id: string; _user_id: string }
        Returns: boolean
      }
      user_can_access_machine: {
        Args: { _machine_id: string; _user_id: string }
        Returns: boolean
      }
    }
    Enums: {
      app_role: "pcp" | "lider" | "qualidade" | "administrador"
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {
      app_role: ["pcp", "lider", "qualidade", "administrador"],
    },
  },
} as const

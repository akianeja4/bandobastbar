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
    PostgrestVersion: "17.2"
  }
  public: {
    Tables: {
      counter_access_logs: {
        Row: {
          action: string
          assigned_role: string
          created_at: string
          id: string
          user_email: string
          user_id: string
          user_name: string
        }
        ComputedFields: never
        Insert: {
          action: string
          assigned_role: string
          created_at?: string
          id?: string
          user_email: string
          user_id: string
          user_name: string
        }
        Update: {
          action?: string
          assigned_role?: string
          created_at?: string
          id?: string
          user_email?: string
          user_id?: string
          user_name?: string
        }
        Relationships: [
          {
            foreignKeyName: "counter_access_logs_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      counter_attempts: {
        Row: {
          attempts: number
          key: string
          window_start: string
        }
        ComputedFields: never
        Insert: {
          attempts: number
          key: string
          window_start?: string
        }
        Update: {
          attempts?: number
          key?: string
          window_start?: string
        }
        Relationships: []
      }
      counter_credentials: {
        Row: {
          pin_hash: string
          session_version: number
          user_id: string
        }
        ComputedFields: never
        Insert: {
          pin_hash: string
          session_version?: number
          user_id: string
        }
        Update: {
          pin_hash?: string
          session_version?: number
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "counter_credentials_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: true
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      manager_approvals: {
        Row: {
          action: string
          created_at: string
          id: string
          manager_id: string
        }
        ComputedFields: never
        Insert: {
          action: string
          created_at?: string
          id?: string
          manager_id: string
        }
        Update: {
          action?: string
          created_at?: string
          id?: string
          manager_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "manager_approvals_manager_id_fkey"
            columns: ["manager_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      owner_reservations: {
        Row: {
          email: string
        }
        ComputedFields: never
        Insert: {
          email: string
        }
        Update: {
          email?: string
        }
        Relationships: []
      }
      pos_audit_logs: {
        Row: {
          action: string
          created_at: string
          id: string
          role: string
          user_id: string
          user_name: string
        }
        ComputedFields: never
        Insert: {
          action: string
          created_at?: string
          id?: string
          role: string
          user_id: string
          user_name: string
        }
        Update: {
          action?: string
          created_at?: string
          id?: string
          role?: string
          user_id?: string
          user_name?: string
        }
        Relationships: [
          {
            foreignKeyName: "pos_audit_logs_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      pos_device_leases: {
        Row: {
          actor: NonNullable<Json>
          expires_at: string
          id: string
          issued_at: string
          pin_verified: boolean
          public_key: NonNullable<Json>
          revoked: boolean
          user_id: string
        }
        ComputedFields: never
        Insert: {
          actor: NonNullable<Json>
          expires_at?: string
          id?: string
          issued_at?: string
          pin_verified?: boolean
          public_key: NonNullable<Json>
          revoked?: boolean
          user_id: string
        }
        Update: {
          actor?: NonNullable<Json>
          expires_at?: string
          id?: string
          issued_at?: string
          pin_verified?: boolean
          public_key?: NonNullable<Json>
          revoked?: boolean
          user_id?: string
        }
        Relationships: []
      }
      pos_members: {
        Row: {
          discount_kind: string
          discount_value: number
          full_name: string
          id: string
          member_number: string
          rate_rules: NonNullable<Json>
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          discount_kind?: string
          discount_value?: number
          full_name: string
          id: string
          member_number: string
          rate_rules?: NonNullable<Json>
          updated_at?: string
        }
        Update: {
          discount_kind?: string
          discount_value?: number
          full_name?: string
          id?: string
          member_number?: string
          rate_rules?: NonNullable<Json>
          updated_at?: string
        }
        Relationships: []
      }
      pos_sales: {
        Row: {
          created_at: string
          created_by: string
          id: string
          payload: NonNullable<Json>
          table_name: string
          total: number
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by: string
          id: string
          payload: NonNullable<Json>
          table_name: string
          total: number
        }
        Update: {
          created_at?: string
          created_by?: string
          id?: string
          payload?: NonNullable<Json>
          table_name?: string
          total?: number
        }
        Relationships: [
          {
            foreignKeyName: "pos_sales_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      pos_staff_roles: {
        Row: {
          enabled: boolean
          role: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          enabled?: boolean
          role: string
          user_id: string
        }
        Update: {
          enabled?: boolean
          role?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "pos_staff_roles_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: true
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      pos_state: {
        Row: {
          catalog: NonNullable<Json>
          id: number
          register: NonNullable<Json>
          revision: number
        }
        ComputedFields: never
        Insert: {
          catalog: NonNullable<Json>
          id: number
          register: NonNullable<Json>
          revision?: number
        }
        Update: {
          catalog?: NonNullable<Json>
          id?: number
          register?: NonNullable<Json>
          revision?: number
        }
        Relationships: []
      }
      pos_sync_events: {
        Row: {
          device_timestamp: string
          event: NonNullable<Json>
          event_id: string
          lease_id: string | null
          reason: string | null
          received_at: string
          revision: number | null
          status: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          device_timestamp: string
          event: NonNullable<Json>
          event_id: string
          lease_id?: string | null
          reason?: string | null
          received_at?: string
          revision?: number | null
          status: string
          user_id: string
        }
        Update: {
          device_timestamp?: string
          event?: NonNullable<Json>
          event_id?: string
          lease_id?: string | null
          reason?: string | null
          received_at?: string
          revision?: number | null
          status?: string
          user_id?: string
        }
        Relationships: []
      }
      profiles: {
        Row: {
          display_name: string
          id: string
        }
        ComputedFields: never
        Insert: {
          display_name?: string
          id: string
        }
        Update: {
          display_name?: string
          id?: string
        }
        Relationships: []
      }
      user_roles: {
        Row: {
          id: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        ComputedFields: never
        Insert: {
          id?: string
          role?: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Update: {
          id?: string
          role?: Database["public"]["Enums"]["app_role"]
          user_id?: string
        }
        Relationships: []
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      has_role: {
        Args: {
          _role: Database["public"]["Enums"]["app_role"]
          _user_id: string
        }
        Returns: boolean
      }
      list_staff: {
        Args: Record<PropertyKey, never>
        Returns: {
          display_name: string
          staff_id: string
          staff_role: Database["public"]["Enums"]["app_role"]
        }[]
      }
      pos_change_staff: {
        Args: {
          _actor: string
          _actor_name: string
          _pin_hash: string
          _role: string
          _target: string
        }
        Returns: undefined
      }
      pos_collect_due:
        | {
            Args: {
              _id: string
              _name: string
              _role: string
              _user_id: string
            }
            Returns: undefined
          }
        | {
            Args: {
              _id: string
              _method: string
              _name: string
              _role: string
              _user_id: string
            }
            Returns: undefined
          }
      pos_commit: {
        Args: {
          _action: string
          _catalog: Json
          _counter_action: string
          _email: string
          _name: string
          _register: Json
          _revision: number
          _role: string
          _sale: Json
          _user_id: string
        }
        Returns: number
      }
      pos_commit_device_event: {
        Args: {
          _action: string
          _catalog: Json
          _counter_action: string
          _email: string
          _event: Json
          _name: string
          _register: Json
          _role: string
          _sale: Json
        }
        Returns: number
      }
      pos_daily_report: { Args: { _from: string; _to: string }; Returns: Json }
      pos_is_admin: { Args: Record<PropertyKey, never>; Returns: boolean }
      pos_member_daily_report: {
        Args: { _from: string; _to: string }
        Returns: Json
      }
      pos_record_device_login: {
        Args: { _event: Json; _name: string; _role: string }
        Returns: number
      }
      pos_staff_directory: {
        Args: { _offset?: number }
        Returns: {
          confirmed: boolean
          display_name: string
          email: string
          enabled: boolean
          has_pin: boolean
          role: string
          user_id: string
        }[]
      }
      pos_take_attempt: {
        Args: { _key: string; _limit: number; _minutes: number }
        Returns: boolean
      }
      set_staff_role: {
        Args: {
          _role: Database["public"]["Enums"]["app_role"]
          _staff_id: string
        }
        Returns: undefined
      }
    }
    Enums: {
      app_role: "cashier" | "captain" | "manager"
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
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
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
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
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
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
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
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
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
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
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
      app_role: ["cashier", "captain", "manager"],
    },
  },
} as const
